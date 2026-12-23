// Vroegsignalering van schulden (Wet gemeentelijke schuldhulpverlening art. 3 lid 1
// onder b; Leidraad Prioriteren en opvolgen vroegsignalen, NVVK/VNG/Divosa).
//
// - Verhuurder, energie, water en zorgverzekeraar melden een achterstand. Zij moeten
//   eerst zelf iets gedaan hebben: herinnering, persoonlijk contact, op hulp wijzen.
// - Signalen over dezelfde inwoner komen in een melding. Wie al een traject bij
//   schuldhulp heeft, wordt niet nog eens benaderd.
// - Het afwegingskader kiest de contactvorm. Bij een dreigende ontruiming, afsluiting
//   of royement doet de gemeente binnen drie werkdagen een aanbod.
// - Zegt de inwoner ja, dan is dat de aanvraag voor schuldhulp (module schuldhulp).
// - Geen contact na 28 dagen: de melding sluit vanzelf.
// - De signaalpartner hoort alleen de afgesproken terugkoppeling, nooit wat de inwoner wil.
//
// VOORBEELDWAARDEN: de grenzen in KADER komen uit bijlage 12 van de aanbesteding van
// Almere (TenderNed 422408, 2026). Die is kort; hoe de rijen samenlopen is hier ingevuld.

const P = "nl.vng.vroegsignalering.";
const S = P + "signaal", V = P + "melding";
const h = (s) => V + "." + s;
const TEAM = "vroegsignalering";
const BESTAAND = ["aangemeld", "intake", "stabilisatie", "saldo-opgave", "voorstel", "akkoord", "dwangakkoord", "aflossen", "nazorg"];

const KADER = {
  huisbezoekVanaf: 25000, huisbezoekMaanden: [2, 4], hoogBedrag: 100000,
  telefoonVanaf: 30000, mailRecidive: 20000,
  jongereTot: 27, sluitNaDagen: 28, recidiveMaanden: 6,
  contactWerkdagen: 10, bedreigendWerkdagen: 3,
};

// Welke contactvorm past bij deze stapel signalen?
function route(m) {
  const k = KADER;
  if (m.bedreigend) return ["huisbezoek", "er dreigt een ontruiming, afsluiting of royement"];
  if (m.signalen > 1) return ["huisbezoek", `${m.signalen} signalen tegelijk`];
  if (m.totaal >= k.hoogBedrag) return ["huisbezoek", `hoog bedrag (${euro(m.totaal)})`];
  if (m.totaal > k.huisbezoekVanaf && m.maanden >= k.huisbezoekMaanden[0] && m.maanden <= k.huisbezoekMaanden[1])
    return ["huisbezoek", `${m.maanden} maanden achterstand en meer dan ${euro(k.huisbezoekVanaf)}`];
  if (m.jongere) return ["sms", `jonger dan ${k.jongereTot} jaar`];
  if (m.totaal > k.telefoonVanaf) return ["telefoon", `meer dan ${euro(k.telefoonVanaf)}`];
  if (m.recidive && m.totaal > k.mailRecidive) return ["e-mail", "eerder een signaal gehad"];
  return ["kaart", "laag bedrag, eerste signaal"];
}

function isJongere(inwoner, nu) {
  const p = brp.persoon(inwoner);
  return !!(p && p.geboortedatum) && tijd.jaren(p.geboortedatum + "T00:00:00.000Z", KADER.jongereTot) > nu;
}

const terugkoppelen = (melding, wat) =>
  query(S, `melding = '${melding}'`).map((s) => wijzig(s._meta.subject, { terugkoppeling: wat }));

function sluit(id, resultaat, nu, extra) {
  return klaar([
    wijzig(id, { status: "afgesloten", resultaat, afgesloten: nu, ...(extra || {}) }),
    ...terugkoppelen(id, "afgesloten"),
    taak.klaar(id, "contact", nu), taak.vervalt(id, "aanbod"), wekkers.annuleer(id, "einde"), wekkers.annuleer(id, "contact"),
  ]);
}

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, nu = i.nu, id = e.subject;
  if (e.type === S + ".ontvangen") return signaal(i, d, nu, id);
  const m = i.stand, soort = soortVan(e.type, V + ".");
  if (!m) return weiger("Deze melding bestaat niet.");
  if (["afgesloten", "hulp-geaccepteerd"].includes(m.status)) return weiger("Deze melding is al afgerond.");

  if (soort === "contact-geprobeerd") {
    if (d.uitkomst && d.resultaat !== "gesproken") return weiger("Een uitkomst kan alleen na een gesprek.");
    if (d.resultaat === "gesproken" && !d.uitkomst) return weiger("Leg vast wat de inwoner wil.");
    const nr = (m.pogingen || 0) + 1;
    const poging = maak(`${id}/poging/${nr}`, P + "contactpoging", {
      melding: id, inwoner: m.inwoner, wijze: d.wijze, resultaat: d.resultaat,
      ...(d.notitie ? { notitie: d.notitie } : {}), door: i.actor.id, op: nu,
    });
    const velden = { pogingen: nr, ...(d.resultaat === "gesproken" ? { bereikt: true } : {}) };
    if (d.uitkomst === "wil-hulp") return hulp(id, m, nu, velden, [poging]);
    if (["zelf-geregeld", "geen-hulp-gewenst"].includes(d.uitkomst)) {
      const uit = sluit(id, d.uitkomst, nu, velden);
      return klaar([poging, ...uit.commits]);
    }
    return klaar([
      poging, wijzig(id, { ...velden, status: "in-contact" }), wekkers.annuleer(id, "contact"),
      taak.open(id, "contact", { titel: d.uitkomst === "denkt-na" ? "Nog eens contact opnemen" : `Nieuwe poging (${nr} gedaan)`,
        team: TEAM, handeling: h("contact-geprobeerd"), deadline: tijd.eindeDag(tijd.werkdagen(nu, m.bedreigend ? 1 : 5)) }, nu),
      taak.open(id, "aanbod", { titel: "Wilt u hulp bij uw rekeningen?", voor: m.inwoner, handeling: h("hulp-geaccepteerd"), deadline: m.einde }, nu),
    ]);
  }
  if (soort === "hulp-geaccepteerd") return hulp(id, m, nu, { bereikt: true }, []);
  if (soort === "hulp-afgewezen") return sluit(id, "geen-hulp-gewenst", nu, { bereikt: true });
  if (soort === "onterecht") {
    const uit = sluit(id, "onterecht", nu);
    const signalen = new Set(query(S, `melding = '${id}'`).map((s) => s._meta.subject));
    return klaar(uit.commits.map((c) => (c && signalen.has(c.resourceId) ? wijzig(c.resourceId, { terugkoppeling: d.reden }) : c)));
  }
  if (soort === "afgesloten") return sluit(id, d.resultaat, nu);
  return weiger(`Onbekende handeling ${e.type}.`);
}

const hulp = (id, m, nu, velden, vooraf) => klaar([
  ...vooraf,
  wijzig(id, { ...velden, status: "hulp-geaccepteerd", resultaat: "hulp", traject: `${id}/schuldhulp`, afgesloten: nu }),
  // De partner hoort dat iemand bekend is, zodat hij niet verder int; niet waarom.
  ...terugkoppelen(id, "bekend-bij-schuldhulp"),
  taak.klaar(id, "contact", nu), taak.klaar(id, "aanbod", nu), wekkers.annuleer(id, "einde"), wekkers.annuleer(id, "contact"),
]);

function signaal(i, d, nu, id) {
  if (i.stand) return weiger("Dit signaal is al gemeld.");
  const mist = Object.entries({ herinnering: "een schriftelijke herinnering", contact: "persoonlijk contact", gewezenOpHulp: "wijzen op schuldhulp", geinformeerd: "vertellen dat de gemeente het hoort" })
    .filter(([k]) => !d.inspanningen[k]).map(([, v]) => v);
  if (mist.length) return weiger(`Doe eerst zelf: ${mist.join(", ")}.`);
  const dreiging = d.dreiging || "geen";
  const basis = {
    inwoner: d.inwoner, partner: i.actor.id, partnerNaam: i.actor.claims.naam || i.actor.id, soort: d.soort,
    bedrag: d.bedrag, maanden: d.maanden, dreiging, inspanningen: d.inspanningen, ontvangen: nu,
  };
  // Al een lopend traject? Dan alleen terugmelden (eis: geen tweede benadering).
  const traject = query("nl.vng.schuldhulp.traject", `inwoner = '${d.inwoner}' OR partner = '${d.inwoner}'`).find((t) => BESTAAND.includes(t.status));
  if (traject) return klaar([maak(id, S, { ...basis, terugkoppeling: "bekend-bij-schuldhulp" })]);

  const eerder = query(V, `inwoner = '${d.inwoner}'`);
  const open = eerder.find((m) => ["nieuw", "in-contact"].includes(m.status));
  const nieuw = { signalen: 1, totaal: d.bedrag, maanden: d.maanden, bedreigend: dreiging !== "geen", soorten: [d.soort] };
  const m = open ? {
    signalen: open.signalen + 1, totaal: open.totaal + d.bedrag, maanden: Math.max(open.maanden, d.maanden),
    bedreigend: open.bedreigend || nieuw.bedreigend, soorten: [...new Set([...open.soorten, d.soort])],
  } : nieuw;
  m.recidive = eerder.some((x) => x.status === "afgesloten" && x.afgesloten > tijd.maanden(nu, -KADER.recidiveMaanden));
  m.jongere = isJongere(d.inwoner, nu);
  [m.route, m.routeReden] = route(m);
  const mid = open ? open._meta.subject : `${id}/melding`;
  const contactVoor = tijd.eindeDag(tijd.werkdagen(nu, m.bedreigend ? KADER.bedreigendWerkdagen : KADER.contactWerkdagen));
  // Een nieuw signaal mag de eerste afspraak niet naar achteren schuiven.
  const voor = open && open.contactVoor < contactVoor ? open.contactVoor : contactVoor;
  const einde = tijd.eindeDag(tijd.dagen(nu, KADER.sluitNaDagen));
  return klaar([
    open ? wijzig(mid, { ...m, contactVoor: voor, einde }) : maak(mid, V, { inwoner: d.inwoner, ...m, status: "nieuw", bereikt: false, pogingen: 0, ontvangen: nu, contactVoor: voor, einde, team: TEAM }),
    maak(id, S, { ...basis, melding: mid, terugkoppeling: "in-behandeling" }),
    taak.open(mid, "contact", { titel: `Contact opnemen: ${m.route}`, toelichting: m.routeReden, team: TEAM, handeling: h("contact-geprobeerd"),
      deadline: voor, prioriteit: m.bedreigend ? "hoog" : "normaal" }, nu),
    wekkers.zet(mid, "contact", voor), wekkers.zet(mid, "einde", einde),
  ]);
}

function reageer(i) {
  const e = i.event;
  if (e.type === S + ".ontvangen") {
    const s = i.stand;
    if (!s || !s.melding) return null;
    const m = stand(s.melding);
    // Alleen bij het eerste signaal: geen stapel post over dezelfde melding.
    if (!m || m.signalen > 1 || !["e-mail", "sms", "kaart"].includes(m.route)) return null;
    return { handelingen: [verstuur(s.melding, "aanbod", m.inwoner, "Kunnen we u helpen met uw rekeningen?",
      "We hoorden dat het betalen van een vaste rekening misschien niet lukt. Dat kan iedereen gebeuren. We denken gratis met u mee. Wilt u dat? Laat het weten in uw zaak of bel ons.", i.nu)] };
  }
  const m = i.stand;
  if (!m || m.status !== "afgesloten" || soortVan(e.type, V + ".") !== "hulp-afgewezen") return null;
  return { handelingen: [verstuur(e.subject, "afgewezen", m.inwoner, "U wilt nu geen hulp",
    "Dat is goed. Bedenkt u zich? U kunt altijd hulp bij schulden vragen, ook als het later misgaat.", i.nu)] };
}

function wekker(i) {
  const w = i.wekker, m = i.stand;
  if (!m || !["nieuw", "in-contact"].includes(m.status)) return null;
  if (w.naam === "contact" && m.status === "nieuw")
    return { handelingen: [verstuur(w.zaak, "contact-te-laat", "team:" + TEAM, "Nog geen contact gezocht",
      `Voor melding ${w.zaak} had contact gezocht moeten zijn voor ${tijd.leesbaar(m.contactVoor)}.`, i.nu)] };
  if (w.naam === "einde")
    return { handelingen: [{ type: h("afgesloten"), subject: w.zaak, data: { resultaat: "geen-contact" } }] };
  return null;
}

function mogelijk(i) {
  const m = i.stand;
  if (!m) return [S + ".ontvangen"];
  if (!m.route) return [];
  return ["nieuw", "in-contact"].includes(m.status)
    ? [h("contact-geprobeerd"), h("hulp-geaccepteerd"), h("hulp-afgewezen"), h("onterecht")] : [];
}

function vraag(i) {
  if (i.vraag !== "route") return { fout: "Onbekende vraag." };
  const [r, reden] = route(i.data || {});
  return { route: r, reden };
}
