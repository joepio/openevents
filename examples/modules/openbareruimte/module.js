// Meldingen openbare ruimte.
//
// - Dubbel: een open melding van dezelfde categorie binnen 25 meter en 14 dagen? Dan
//   wordt de nieuwe melding daaraan gekoppeld; de melder hoort mee wat er gebeurt.
// - Toewijzen: het team volgt uit het gebied (een rechthoek met team en categorieen).
// - Termijn: per categorie in werkdagen; gevaarlijke situaties dezelfde dag.
// - Terugkoppeling: bij afhandelen krijgen alle melders bericht en kunnen ze binnen
//   14 dagen heropenen of een cijfer geven.
// - Aanvullen: de behandelaar kan de melder iets vragen (een taak voor de melder); de
//   melder kan altijd aanvullen zolang de melding open is, met tekst of foto's.
// - Kanalen: meldhet.chat handelt namens zijn melders (header OpenEvents-Namens); de
//   melding krijgt dan als kanaal de id van dat kanaal.

const P = "nl.vng.openbareruimte.melding.";
const T = "nl.vng.openbareruimte.melding";
const A = "nl.vng.openbareruimte.aanvulling";
const h = (s) => P + s;

const CATEGORIE = {
  "losse-tegel": { werkdagen: 10, prioriteit: "normaal", naam: "losse tegel" },
  "gat-in-weg": { werkdagen: 3, prioriteit: "hoog", naam: "gat in de weg" },
  "zwerfvuil": { werkdagen: 3, prioriteit: "normaal", naam: "zwerfvuil" },
  "volle-container": { werkdagen: 2, prioriteit: "normaal", naam: "volle container" },
  "straatverlichting": { werkdagen: 10, prioriteit: "normaal", naam: "straatverlichting" },
  "groen": { werkdagen: 15, prioriteit: "laag", naam: "groen" },
  "graffiti": { werkdagen: 10, prioriteit: "laag", naam: "graffiti" },
  "gevaarlijke-situatie": { werkdagen: 0, prioriteit: "hoog", naam: "gevaarlijke situatie" },
  "overig": { werkdagen: 10, prioriteit: "normaal", naam: "melding" },
};
const OPEN = ["gemeld", "in-behandeling", "ingepland", "heropend"];
const STRAAL = 25; // meter
const GRAAD = 0.0005; // ruim 35 meter in breedte, 55 in hoogte: de voorselectie

function streef(nu, cat) {
  const c = CATEGORIE[cat];
  return c.werkdagen === 0 ? tijd.eindeDag(nu) : tijd.eindeDag(tijd.werkdagen(nu, c.werkdagen));
}

// Het dichtstbijzijnde open melding van dezelfde categorie, als die dichtbij genoeg is.
function dubbel(d, nu) {
  const kandidaten = query(T, {
    op: "and", args: [
      { op: "=", args: [{ property: "categorie" }, d.categorie] },
      { op: "in", args: [{ property: "status" }, OPEN] },
      { op: ">=", args: [{ property: "lon" }, d.lon - GRAAD] }, { op: "<=", args: [{ property: "lon" }, d.lon + GRAAD] },
      { op: ">=", args: [{ property: "lat" }, d.lat - GRAAD] }, { op: "<=", args: [{ property: "lat" }, d.lat + GRAAD] },
      { op: ">=", args: [{ property: "gemeld" }, tijd.dagen(nu, -14)] },
    ] });
  let beste = null;
  for (const m of kandidaten) {
    const a = afstand([d.lon, d.lat], [m.lon, m.lat]);
    if (a <= STRAAL && (!beste || a < beste.a)) beste = { m, a };
  }
  return beste ? beste.m : null;
}

function teamVoor(d) {
  const gebieden = query("nl.vng.openbareruimte.gebied", {
    op: "and", args: [
      { op: "<=", args: [{ property: "minLon" }, d.lon] }, { op: ">=", args: [{ property: "maxLon" }, d.lon] },
      { op: "<=", args: [{ property: "minLat" }, d.lat] }, { op: ">=", args: [{ property: "maxLat" }, d.lat] },
    ] });
  // Een gebied dat de categorie noemt, gaat voor een algemeen gebied.
  const specifiek = gebieden.find((g) => (g.categorieen || []).includes(d.categorie));
  const algemeen = gebieden.find((g) => !(g.categorieen || []).length);
  return (specifiek || algemeen || { team: "buitenruimte" }).team;
}

// Wie gaat over deze plek? Een beheerder die de categorie noemt, gaat voor een algemene.
// Geen beheerder gevonden: dan de gemeente zelf.
function beheerderVoor(d) {
  const kandidaten = query("nl.vng.openbareruimte.beheerder", {
    op: "and", args: [
      { op: "<=", args: [{ property: "minLon" }, d.lon] }, { op: ">=", args: [{ property: "maxLon" }, d.lon] },
      { op: "<=", args: [{ property: "minLat" }, d.lat] }, { op: ">=", args: [{ property: "maxLat" }, d.lat] },
    ] });
  const voor = kandidaten.filter((b) => !d.categorie || !(b.categorieen || []).length || b.categorieen.includes(d.categorie));
  // De kleinste rechthoek wint: een spoorzone binnen de gemeente gaat voor de gemeente.
  const opp = (b) => (b.maxLon - b.minLon) * (b.maxLat - b.minLat);
  voor.sort((a, b) => ((b.categorieen || []).length - (a.categorieen || []).length) || opp(a) - opp(b));
  return voor[0] || null;
}

// Een eerste gok aan de hand van woorden in de omschrijving; de melder kiest zelf.
const WOORDEN = {
  "losse-tegel": ["tegel", "stoep", "trottoir", "struikel"],
  "gat-in-weg": ["gat", "kuil", "asfalt", "weg kapot", "scheur"],
  "zwerfvuil": ["vuil", "afval", "rommel", "zwerf", "dump", "troep"],
  "volle-container": ["container", "glasbak", "papierbak", "vol"],
  "straatverlichting": ["lamp", "lantaarn", "verlichting", "donker", "licht"],
  "groen": ["boom", "tak", "gras", "struik", "onkruid", "heg"],
  "graffiti": ["graffiti", "bekladding", "tag", "spuitbus"],
  "gevaarlijke-situatie": ["gevaar", "gevaarlijk", "omgevallen", "kabel", "brand", "lekkage"],
};
function categorieUit(tekst) {
  const t = (tekst || "").toLowerCase();
  let beste = null;
  for (const [cat, woorden] of Object.entries(WOORDEN)) {
    const n = woorden.filter((w) => t.includes(w)).length;
    if (n && (!beste || n > beste.n)) beste = { cat, n };
  }
  return beste ? beste.cat : null;
}

// Een kort nummer voor de melder en de werkplek, afgeleid van de zaak (FNV-1a): zelfde
// zaak, zelfde nummer, ook bij opnieuw versturen. Geen volgnummer: dat vraagt een
// teller in het register, die modules nog niet hebben.
function nummer(zaak) {
  let h = 0x811c9dc5;
  for (let k = 0; k < zaak.length; k++) h = Math.imul(h ^ zaak.charCodeAt(k), 0x01000193) >>> 0;
  return "MOR-" + String(h % 100000000).padStart(8, "0");
}

// Naar wie gaan berichten: de ingelogde melder, of het e-mailadres dat hij opgaf.
const aanVan = (x) => x.melder || (x.email ? "mailto:" + x.email : null);

function teamTaak(zaak, m, nu) {
  return taak.open(zaak, "afhandelen", {
    titel: `${CATEGORIE[m.categorie].naam}${m.adres ? ", " + m.adres : ""}`, team: m.team,
    handeling: h("afgehandeld"), deadline: m.streefdatum, toelichting: m.omschrijving || "",
  }, nu);
}

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, m = i.stand, nu = i.nu, zaak = e.subject;
  const soort = soortVan(e.type, P);
  const rol = (i.actor.claims || {}).rol;

  if (soort === "gedaan") {
    if (m) return weiger("Deze melding bestaat al.");
    const melder = rol === "inwoner" ? i.actor.id : d.namens || null;
    const kanaal = (i.actor.claims || {}).kanaal
      || { inwoner: "app", kcc: "kcc", signalen: "signalen", medewerker: "intern" }[rol] || "anders";
    const basis = {
      ...(melder ? { melder } : {}), kanaal, categorie: d.categorie, omschrijving: d.omschrijving || "", lon: d.lon, lat: d.lat,
      adres: d.adres || "", fotos: d.fotos || [], terugkoppeling: d.terugkoppeling !== false && !!(melder || d.email),
      gemeld: nu, nummer: nummer(zaak), ...(d.externId ? { externId: d.externId } : {}), ...(d.email ? { email: d.email } : {}),
    };
    // Gaat een ander over deze plek, dan meteen door, zonder taak of termijn hier.
    const b = beheerderVoor(d);
    if (b && !b.eigen) {
      return klaar([maak(zaak, T, { ...basis, status: "doorgestuurd", beheerder: b.organisatie, doorgestuurdNaar: b.naam,
        toelichting: b.toelichting || "" })]);
    }
    const hoofd = dubbel(d, nu);
    if (hoofd) {
      return klaar([
        maak(zaak, T, { ...basis, status: "gekoppeld", hoofdmelding: hoofd._meta.subject, team: hoofd.team, prioriteit: hoofd.prioriteit, streefdatum: hoofd.streefdatum }),
        wijzig(hoofd._meta.subject, { aantalMelders: (hoofd.aantalMelders || 1) + 1 }),
      ]);
    }
    const team = teamVoor(d);
    const c = CATEGORIE[d.categorie];
    const nieuw = { ...basis, status: "gemeld", team, prioriteit: c.prioriteit, streefdatum: streef(nu, d.categorie), aantalMelders: 1 };
    return klaar([
      maak(zaak, T, nieuw),
      teamTaak(zaak, nieuw, nu),
      wekkers.zet(zaak, "termijn", nieuw.streefdatum),
    ]);
  }
  if (!m) return weiger("Deze melding bestaat niet.");
  if (m.status === "gekoppeld" && soort !== "beoordeeld")
    return weiger(`Deze melding hoort bij ${m.hoofdmelding}; daar gebeurt het.`);

  if (soort === "opgepakt") {
    if (!["gemeld", "heropend"].includes(m.status)) return weiger(`De melding is al ${m.status}.`);
    return klaar([wijzig(zaak, { status: "in-behandeling", behandelaar: i.actor.id })]);
  }
  if (soort === "ingepland") {
    if (!OPEN.includes(m.status)) return weiger(`De melding is ${m.status}.`);
    if (d.op < tijd.datum(nu)) return weiger("Inplannen kan niet in het verleden.");
    return klaar([wijzig(zaak, { status: "ingepland", ingeplandOp: d.op })]);
  }
  if (soort === "doorgestuurd") {
    if (!OPEN.includes(m.status)) return weiger(`De melding is ${m.status}.`);
    if (!!d.team === !!d.organisatie) return weiger("Stuur door naar een ander team of naar een andere organisatie (een van beide).");
    if (d.team) {
      if (d.team === m.team) return weiger("Dat is al het team van deze melding.");
      return klaar([wijzig(zaak, { team: d.team, status: "gemeld" }), wijzig(taak.id(zaak, "afhandelen"), { team: d.team })]);
    }
    return klaar([
      wijzig(zaak, { status: "doorgestuurd", doorgestuurdNaar: d.organisatie, toelichting: d.toelichting || "" }),
      taak.vervalt(zaak, "afhandelen"), wekkers.annuleer(zaak, "termijn"),
    ]);
  }
  if (soort === "afgehandeld") {
    if (!OPEN.includes(m.status)) return weiger(`De melding is ${m.status}.`);
    const af = { status: "afgehandeld", resultaat: d.resultaat, toelichting: d.toelichting || "", afgehandeld: nu, heropenbaarTot: tijd.eindeDag(tijd.dagen(nu, 14)) };
    const commits = [wijzig(zaak, af), taak.klaar(zaak, "afhandelen", nu), wekkers.annuleer(zaak, "termijn")];
    // Gekoppelde meldingen zijn daarmee ook klaar.
    for (const g of query(T, `hoofdmelding = '${zaak}' AND status = 'gekoppeld'`))
      commits.push(wijzig(g._meta.subject, { status: "afgehandeld", resultaat: d.resultaat, toelichting: d.toelichting || "", afgehandeld: nu, heropenbaarTot: af.heropenbaarTot }));
    return klaar(commits);
  }
  if (soort === "heropend") {
    if (m.status !== "afgehandeld") return weiger("Alleen een afgehandelde melding kan heropend worden.");
    if (nu > m.heropenbaarTot) return weiger(`Heropenen kon tot ${tijd.leesbaar(m.heropenbaarTot)}. Doe een nieuwe melding.`);
    // Was dit een gekoppelde melding, dan gaat de hoofdmelding weer open.
    const doel = m.hoofdmelding || zaak;
    const hm = m.hoofdmelding ? stand(m.hoofdmelding) : m;
    const streefdatum = streef(nu, hm.categorie);
    return klaar([
      ...(m.hoofdmelding ? [wijzig(zaak, { status: "gekoppeld" })] : []),
      wijzig(doel, { status: "heropend", streefdatum, heropendOm: d.reden, teLaat: false }),
      wijzig(taak.id(doel, "afhandelen"), { status: "open", deadline: streefdatum, afgerond: null, toelichting: "Heropend: " + d.reden }),
      wekkers.verzet(doel, "termijn", streefdatum),
    ]);
  }
  if (soort === "beoordeeld") {
    if (m.status !== "afgehandeld") return weiger("Beoordelen kan na afhandeling.");
    if (m.tevredenheid) return weiger("U gaf al een cijfer.");
    return klaar([wijzig(zaak, { tevredenheid: d.tevredenheid }), taak.klaar(zaak, "beoordelen", nu)]);
  }
  if (soort === "geannuleerd") {
    if (m.status !== "gemeld") return weiger("Intrekken kan zolang niemand de melding heeft opgepakt.");
    return klaar([wijzig(zaak, { status: "geannuleerd" }), taak.vervalt(zaak, "afhandelen"), wekkers.annuleer(zaak, "termijn")]);
  }
  if (soort === "aanvulling-gevraagd") {
    if (!OPEN.includes(m.status)) return weiger(`De melding is ${m.status}.`);
    if (!m.melder) return weiger("Deze melder heeft geen account of kanaal; bel of mail de melder zelf.");
    return klaar([
      wijzig(zaak, { aanvullingGevraagd: d.vraag }),
      taak.open(zaak, "aanvullen", { titel: "Vul uw melding aan", toelichting: d.vraag, voor: m.melder, handeling: h("aangevuld") }, nu),
    ]);
  }
  if (soort === "aangevuld") {
    if (!OPEN.includes(m.status)) return weiger(`De melding is ${m.status}; aanvullen kan niet meer. Doe zo nodig een nieuwe melding.`);
    const commits = [maak(`${zaak}/aanvulling/${e.id}`, A, {
      melding: zaak, melder: m.melder, tekst: d.tekst || "", fotos: d.fotos || [], geplaatst: nu,
      ...(m.aanvullingGevraagd ? { vraag: m.aanvullingGevraagd } : {}),
    })];
    const patch = {
      ...(d.fotos && d.fotos.length ? { fotos: [...(m.fotos || []), ...d.fotos] } : {}),
      ...(m.aanvullingGevraagd ? { aanvullingGevraagd: null } : {}),
    };
    if (Object.keys(patch).length) commits.push(wijzig(zaak, patch));
    if (m.aanvullingGevraagd) commits.push(taak.klaar(zaak, "aanvullen", nu));
    return klaar(commits);
  }
  if (soort === "termijn-verstreken") {
    if (!OPEN.includes(m.status)) return weiger("Niet meer open.");
    return klaar([wijzig(zaak, { teLaat: true })]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const e = i.event, m = i.stand, zaak = e.subject;
  if (!m) return null;
  const soort = soortVan(e.type, P);
  const naam = CATEGORIE[m.categorie].naam;
  const aan = aanVan(m);
  if (soort === "gedaan") {
    const uit = [];
    if (aan && m.status === "doorgestuurd")
      return { handelingen: [verstuur(zaak, "doorgestuurd", aan, "Uw melding is doorgestuurd",
        `Deze plek valt onder ${m.doorgestuurdNaar}. We hebben uw melding daarheen gestuurd. ${m.toelichting}`.trim(), i.nu)] };
    if (aan && m.status === "gekoppeld")
      uit.push(verstuur(zaak, "ontvangen", aan, "Uw melding is ontvangen",
        `Bedankt. Iemand anders meldde dit al; we houden u op de hoogte van wat ermee gebeurt.`, i.nu));
    else if (aan)
      uit.push(verstuur(zaak, "ontvangen", aan, "Uw melding is ontvangen",
        `Bedankt voor uw melding (${naam}). We streven ernaar dit op te lossen voor ${tijd.leesbaar(m.streefdatum)}.`, i.nu));
    if (m.prioriteit === "hoog" && m.status !== "gekoppeld")
      uit.push(verstuur(zaak, "spoed", "team:" + m.team, `Spoed: ${naam}`,
        `${m.adres || `${m.lat}, ${m.lon}`}: ${m.omschrijving}`, i.nu));
    return uit.length ? { handelingen: uit } : null;
  }
  if (soort === "afgehandeld") {
    // Alle melders: deze en de gekoppelde.
    const uitleg = { "opgelost": "is opgelost", "niet-opgelost": "konden we niet oplossen", "geen-actie-nodig": "vroeg geen actie van ons" }[m.resultaat];
    const melders = [m, ...query(T, `hoofdmelding = '${zaak}'`)].filter((x) => aanVan(x) && x.terugkoppeling);
    const uit = [];
    for (const x of melders) {
      const id = x._meta ? x._meta.subject : zaak;
      uit.push(verstuur(id, "afgehandeld-" + e.id.slice(-6), aanVan(x), "Uw melding is afgehandeld",
        `Uw melding (${naam}) ${uitleg}. ${m.toelichting}\n\nNiet tevreden? U kunt de melding heropenen tot ${tijd.leesbaar(m.heropenbaarTot)}.`, i.nu));
      if (x.melder) uit.push(taak.handeling(taak.open(id, "beoordelen", { titel: "Hoe tevreden bent u over de afhandeling?", voor: x.melder, handeling: h("beoordeeld"), deadline: m.heropenbaarTot }, i.nu)));
    }
    return { handelingen: uit };
  }
  if (soort === "aanvulling-gevraagd" && aan)
    return { handelingen: [verstuur(zaak, "vraag-" + e.id.slice(-6), aan, "Vraag over uw melding",
      `Over uw melding (${naam}): ${e.data.vraag}`, i.nu)] };
  if (soort === "aangevuld" && m.team)
    return { handelingen: [verstuur(zaak, "aangevuld-" + e.id.slice(-6), "team:" + m.team, `Aanvulling: ${naam}`,
      `${m.adres || zaak}: ${e.data.tekst || ""}${(e.data.fotos || []).length ? ` (${e.data.fotos.length} foto's)` : ""}`.trim(), i.nu)] };
  if (soort === "doorgestuurd" && m.status === "doorgestuurd" && aan)
    return { handelingen: [verstuur(zaak, "doorgestuurd", aan, "Uw melding is doorgestuurd",
      `Dit valt onder ${m.doorgestuurdNaar}. We hebben uw melding daarheen gestuurd. ${m.toelichting}`, i.nu)] };
  return null;
}

function wekker(i) {
  const w = i.wekker, m = i.stand;
  if (!m || w.naam !== "termijn" || !OPEN.includes(m.status)) return null;
  return { handelingen: [
    { type: h("termijn-verstreken"), subject: w.zaak, data: {} },
    verstuur(w.zaak, "te-laat-" + tijd.datum(i.nu), "team:" + m.team, "Melding over de termijn",
      `${CATEGORIE[m.categorie].naam} (${m.adres || w.zaak}) had ${tijd.leesbaar(m.streefdatum)} afgehandeld moeten zijn.`, i.nu),
  ] };
}

function mogelijk(i) {
  const m = i.stand;
  if (!m) return [h("gedaan")];
  if (m.status === "gekoppeld") return [];
  if (m.status === "afgehandeld") {
    const uit = m.tevredenheid ? [] : [h("beoordeeld")];
    return i.nu <= m.heropenbaarTot ? [h("heropend"), ...uit] : uit;
  }
  if (!OPEN.includes(m.status)) return [];
  const uit = [h("ingepland"), h("doorgestuurd"), h("afgehandeld"), h("aangevuld")];
  if (m.melder) uit.push(h("aanvulling-gevraagd"));
  if (["gemeld", "heropend"].includes(m.status)) uit.push(h("opgepakt"));
  if (m.status === "gemeld") uit.push(h("geannuleerd"));
  return uit;
}

// Vragen zonder iets te veranderen. "voorstel": wat de meld-app laat zien voordat de
// melder op versturen drukt. Dezelfde regels als bij het melden zelf.
function vraag(i) {
  if (i.vraag !== "voorstel") return { fout: "Onbekende vraag." };
  const d = i.data || {};
  if (typeof d.lon !== "number" || typeof d.lat !== "number") return { fout: "Geef lon en lat." };
  const categorie = CATEGORIE[d.categorie] ? d.categorie : categorieUit(d.omschrijving);
  const b = beheerderVoor({ ...d, categorie });
  const ontvanger = b ? { naam: b.naam, organisatie: b.organisatie, eigen: !!b.eigen, url: b.url || null, toelichting: b.toelichting || null }
    : { naam: "de gemeente", eigen: true };
  const uit = { categorie, categorieen: Object.keys(CATEGORIE).map((k) => ({ id: k, naam: CATEGORIE[k].naam })), ontvanger };
  if (!ontvanger.eigen || !categorie) return uit;
  const hoofd = dubbel({ ...d, categorie }, i.nu);
  return {
    ...uit,
    team: teamVoor({ ...d, categorie }),
    streefdatum: streef(i.nu, categorie),
    // Alleen wat iedereen mag weten: dat er al een melding is, niet van wie.
    dubbel: hoofd ? { status: hoofd.status, aantalMelders: hoofd.aantalMelders || 1, gemeld: hoofd.gemeld, streefdatum: hoofd.streefdatum } : null,
  };
}
