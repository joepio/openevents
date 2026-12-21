// Bestuursrechtelijke handhaving omgevingsrecht (Awb titel 5.3 en 5.4, Omgevingswet
// hoofdstuk 18), met de Landelijke Handhavingsstrategie Omgevingsrecht (LHSO).
//
// Een handhavingszaak begint met overtredingen uit een controle (module toezicht).
// - Interventie: de LHSO-matrix (gevolgen A-D maal gedrag 1-4) geeft een voorstel. De
//   medewerker beslist; wie afwijkt, motiveert (geen automatische besluiten).
// - Prioriteren met motivering, ook "niet oppakken" (dan is de zaak klaar).
// - Voornemen aan elke overtreder apart (Awb 4:8), met een zienswijzetermijn.
// - Besluit last onder dwangsom (Awb 5:32): de een stelt voor, een ander met mandaat
//   stelt vast. Elke overtreder krijgt een eigen besluit, waartegen bezwaar kan.
// - Begunstigingstermijn (5:32a) met een signaal vooraf, eventueel verlengd; daarna
//   een hercontrole via toezicht.
// - Hercontrole: alles opgeheven, dan klaar. Niet opgeheven: dwangsom verbeurd (5:33),
//   innen via de module betaling (invorderingsbeschikking 5:37), volgende hercontrole,
//   tot het maximum. Daarna een taak om bestuursdwang te overwegen.
// - Legalisatie: wordt op hetzelfde adres een vergunning verleend voor de activiteit
//   waar het om ging, dan zijn die overtredingen gelegaliseerd.

const P = "nl.vng.handhaving.";
const Z = P + "zaak";
const h = (s) => P + "zaak." + s;
const eq = (veld, waarde) => ({ op: "=", args: [{ property: veld }, waarde] });
const DAG = 86400000;

// LHSO-interventiematrix, vereenvoudigd: per gevolgen-categorie (A gering, B beperkt,
// C aanzienlijk, D ernstig) en gedrag (1 welwillend, 2 onverschillig, 3 calculerend,
// 4 crimineel). Strategie plus sporen.
const MATRIX = {
  A: ["informeel", "aanwijzing", "last-onder-dwangsom", "last-onder-dwangsom-en-bestraffen"],
  B: ["aanwijzing", "last-onder-dwangsom", "last-onder-dwangsom-en-bestraffen", "last-onder-dwangsom-en-bestraffen"],
  C: ["last-onder-dwangsom", "last-onder-dwangsom", "last-onder-dwangsom-en-bestraffen", "last-onder-dwangsom-en-bestraffen"],
  D: ["bestuursdwang-spoed", "last-onder-dwangsom-en-bestraffen", "last-onder-dwangsom-en-bestraffen", "last-onder-dwangsom-en-bestraffen"],
};
const UITLEG = {
  informeel: "Gesprek of brief; herstel zonder formeel traject.",
  aanwijzing: "Schriftelijke waarschuwing met een hersteltermijn, daarna hercontrole.",
  "last-onder-dwangsom": "Herstel met een last onder dwangsom (Awb 5:32), na een voornemen.",
  "last-onder-dwangsom-en-bestraffen": "Herstel met een last onder dwangsom, en bestraffen: bestuurlijke boete of proces-verbaal (afstemmen met politie en OM).",
  "bestuursdwang-spoed": "Direct herstel met spoedeisende bestuursdwang (Awb 5:31), daarna het besluit op schrift.",
};
const ZWAAR = ["A", "B", "C", "D"];

function interventie(gevolgen, gedrag) {
  const strategie = MATRIX[gevolgen][Number(gedrag) - 1];
  const sporen = strategie.includes("bestraffen") ? ["bestuursrecht", "strafrecht"] : ["bestuursrecht"];
  return { gevolgen, gedrag, cel: gevolgen + gedrag, strategie, sporen, toelichting: UITLEG[strategie], bron: "LHSO 2014, interventiematrix (vereenvoudigd)" };
}

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, z = i.stand, nu = i.nu, zaak = e.subject;
  const soort = soortVan(e.type, P);

  if (soort === "zaak.gestart") {
    if (z) return weiger("Deze handhavingszaak bestaat al.");
    const c = stand(d.controle);
    if (!c) return weiger("Die controle kennen we niet.");
    const ovt = d.overtredingen.map((id) => [id, stand(id)]);
    for (const [id, o] of ovt) {
      if (!o || (o.controle !== d.controle && !(c.hercontroleVan || []).includes(id))) return weiger(`Overtreding ${id} hoort niet bij deze controle.`);
      if (!["geconstateerd", "aanwijzing"].includes(o.status)) return weiger(`Overtreding ${id} is ${o.status}.`);
    }
    // De zwaarste overtreding bepaalt het voorstel; alle overtreders samen, ieder een keer.
    const gevolgen = ovt.map(([, o]) => o.gevolgen).sort((a, b) => ZWAAR.indexOf(b) - ZWAAR.indexOf(a))[0];
    const gedrag = String(Math.max(...ovt.map(([, o]) => Number(o.gedrag))));
    const overtreders = [];
    for (const [, o] of ovt) for (const x of o.overtreders) if (!overtreders.some((y) => y.partij === x.partij)) overtreders.push(x);
    const voorstel = interventie(gevolgen, gedrag);
    return klaar([
      maak(zaak, Z, { controle: d.controle, adres: c.adres, ...(c.punt ? { punt: c.punt } : {}), overtredingen: d.overtredingen,
        overtreders, partijen: overtreders.map((x) => x.partij), interventie: { ...voorstel, voorstel: voorstel.strategie },
        status: "beoordelen", team: "handhaving", gestart: nu, besluiten: [], verbeurd: 0, verbeuringen: [], verlengingen: [] }),
      taak.open(zaak, "beoordelen", { titel: `Handhaving beoordelen: ${c.adres} (LHSO ${voorstel.cel})`, team: "handhaving", handeling: h("voornemen-verzonden") }, nu),
    ]);
  }

  if (soort === "zienswijze.ingediend") {
    const hz = stand(d.zaak);
    if (!hz || hz._meta.type !== Z) return weiger("Die handhavingszaak kennen we niet.");
    if (!hz.partijen.includes(i.actor.id)) return weiger("Alleen een aangeschreven overtreder kan een zienswijze geven.");
    if (hz.status !== "voornemen" || nu > hz.zienswijzeTot) return weiger("Er loopt geen zienswijzetermijn.");
    return klaar([maak(zaak, P + "zienswijze", { zaak: d.zaak, indiener: i.actor.id, tekst: d.tekst, ingediend: nu }),
      taak.klaar(d.zaak, "zienswijze-" + hz.partijen.indexOf(i.actor.id), nu)]);
  }

  if (!z) return weiger("Deze handhavingszaak bestaat niet.");
  if (z.status === "afgerond") return weiger("De handhavingszaak is afgerond.");
  const stopWekkers = ["zienswijzen", "begunstiging", "begunstiging-bijna", "hercontrole"].map((n) => wekkers.annuleer(zaak, n));
  const stopTaken = ["beoordelen", "besluit", "vaststellen", "vervolg"].map((n) => taak.vervalt(zaak, n));

  if (soort === "zaak.geprioriteerd") {
    if (!d.motivering.trim()) return weiger("Motiveer de prioriteit (uitvoeringsbeleid).");
    if (d.prioriteit === "niet-oppakken")
      return klaar([wijzig(zaak, { prioriteit: d.prioriteit, prioriteitMotivering: d.motivering, status: "afgerond", resultaat: "niet-opgepakt", toelichting: d.motivering, afgerond: nu }), ...stopTaken]);
    return klaar([wijzig(zaak, { prioriteit: d.prioriteit, prioriteitMotivering: d.motivering }),
      wijzig(taak.id(zaak, "beoordelen"), { prioriteit: d.prioriteit === "hoog" ? "hoog" : d.prioriteit === "laag" ? "laag" : "normaal" })]);
  }

  if (soort === "zaak.interventie-bepaald") {
    const afwijking = d.strategie !== z.interventie.voorstel;
    if (afwijking && !(d.motivering || "").trim()) return weiger(`De LHSO stelt ${z.interventie.voorstel} voor. Wie afwijkt, motiveert dat.`);
    return klaar([wijzig(zaak, { interventie: { ...z.interventie, strategie: d.strategie, toelichting: UITLEG[d.strategie], afwijking, motivering: d.motivering || "" } })]);
  }

  if (soort === "zaak.voornemen-verzonden") {
    if (["informeel", "aanwijzing"].includes(z.interventie.strategie)) return weiger(`De gekozen interventie is ${z.interventie.strategie}: daar hoort geen last onder dwangsom bij.`);
    if (d.maximum < d.bedrag) return weiger("Het maximum is lager dan de dwangsom.");
    const tot = tijd.eindeDag(tijd.dagen(nu, d.zienswijzedagen || 14));
    return klaar([
      wijzig(zaak, { status: "voornemen", zienswijzeTot: tot, maximum: d.maximum,
        voornemen: { last: d.last, begunstigingsdagen: d.begunstigingsdagen, bedrag: d.bedrag, eenheid: d.eenheid, maximum: d.maximum, verzonden: nu, ondertekendDoor: i.actor.id } }),
      taak.klaar(zaak, "beoordelen", nu),
      ...z.partijen.map((p, n) => taak.open(zaak, "zienswijze-" + n, { titel: "Uw zienswijze op het voornemen tot een last onder dwangsom", voor: p, handeling: P + "zienswijze.ingediend", deadline: tot }, nu)),
      wekkers.zet(zaak, "zienswijzen", tot),
    ]);
  }

  if (soort === "zaak.zienswijzetermijn-voorbij")
    return klaar([wijzig(zaak, { status: "besluitvorming" }), ...z.partijen.map((_, n) => taak.vervalt(zaak, "zienswijze-" + n)),
      taak.open(zaak, "besluit", { titel: `Besluit last onder dwangsom opstellen: ${z.adres}`, team: "handhaving", handeling: h("besluit-voorgesteld") }, nu)]);

  if (soort === "zaak.besluit-voorgesteld") {
    const zienswijzen = query(P + "zienswijze", eq("zaak", zaak));
    if (zienswijzen.length && !/zienswijze/i.test(d.motivering)) return weiger(`Er ${zienswijzen.length === 1 ? "is een zienswijze" : `zijn ${zienswijzen.length} zienswijzen`}: ga daar in de motivering op in.`);
    const v = z.voornemen;
    const voorstel = { last: v.last, eenheid: v.eenheid, motivering: d.motivering, begunstigingsdagen: d.begunstigingsdagen || v.begunstigingsdagen,
      bedrag: d.bedrag || v.bedrag, maximum: d.maximum || v.maximum };
    if (voorstel.maximum < voorstel.bedrag) return weiger("Het maximum is lager dan de dwangsom.");
    return klaar([wijzig(zaak, { status: "ter-vaststelling", voorstel, voorgesteldDoor: i.actor.id, maximum: voorstel.maximum }), taak.klaar(zaak, "besluit", nu),
      taak.open(zaak, "vaststellen", { titel: `Last onder dwangsom vaststellen: ${z.adres}`, team: "handhaving", handeling: h("besluit-vastgesteld") }, nu)]);
  }

  if (soort === "zaak.besluit-teruggestuurd")
    return klaar([wijzig(zaak, { status: "besluitvorming", voorgesteldDoor: null }), taak.vervalt(zaak, "vaststellen"),
      taak.open(zaak, "besluit", { titel: `Besluit aanpassen: ${z.adres}`, toelichting: d.reden, team: "handhaving", handeling: h("besluit-voorgesteld") }, nu)]);

  if (soort === "zaak.besluit-vastgesteld") {
    if (z.voorgesteldDoor === i.actor.id) return weiger("Vier ogen: wie het besluit voorstelde, stelt het niet zelf vast.");
    const v = z.voorstel, tot = tijd.eindeDag(tijd.dagen(nu, v.begunstigingsdagen));
    const besluiten = z.overtreders.map((x, n) => maak(`${zaak}/besluit/${n + 1}`, P + "besluit", {
      zaak, voor: x.partij, ...(x.naam ? { naam: x.naam } : {}), rol: x.rol, soort: "last-onder-dwangsom", last: v.last, datum: nu,
      begunstigingTot: tot, bedrag: v.bedrag, eenheid: v.eenheid, maximum: v.maximum, motivering: v.motivering,
      voorgesteldDoor: z.voorgesteldDoor, vastgesteldDoor: i.actor.id, rechtsmiddel: "bezwaar", bezwaarTot: tijd.eindeDag(tijd.weken(nu, 6)), status: "geldig" }));
    return klaar([...besluiten,
      wijzig(zaak, { status: "begunstigingstermijn", begunstigingTot: tot, besluiten: besluiten.map((b) => b.resourceId) }),
      taak.klaar(zaak, "vaststellen", nu),
      wekkers.zet(zaak, "begunstiging-bijna", tijd.dagen(tot, -3)), wekkers.zet(zaak, "begunstiging", tot)]);
  }

  if (soort === "zaak.begunstiging-verlengd") {
    const tot = tijd.eindeDag(tijd.dagen(z.begunstigingTot, d.dagen));
    return klaar([wijzig(zaak, { begunstigingTot: tot, verlengingen: [...z.verlengingen, { dagen: d.dagen, reden: d.reden, door: i.actor.id, op: nu, tot }] }),
      ...z.besluiten.map((b) => wijzig(b, { begunstigingTot: tot })),
      wekkers.verzet(zaak, "begunstiging-bijna", tijd.dagen(tot, -3)), wekkers.verzet(zaak, "begunstiging", tot)]);
  }

  if (soort === "zaak.hercontrole-gevraagd") return klaar([wijzig(zaak, { status: "hercontrole" })]);

  if (soort === "zaak.dwangsom-verbeurd") {
    const c = stand(d.controle);
    if (!c || c.handhavingszaak !== zaak) return weiger("Die hercontrole hoort niet bij deze zaak.");
    const v = z.voorstel, moment = c.uitgevoerd || nu;
    const vorige = z.verbeuringen.length ? z.verbeuringen[z.verbeuringen.length - 1].tot : z.begunstigingTot;
    const weken = Math.max(1, Math.ceil((new Date(moment).getTime() - new Date(vorige).getTime()) / (7 * DAG)));
    const per = v.eenheid === "per-week" ? v.bedrag * weken : v.bedrag;
    const bedrag = Math.max(0, Math.min(per, v.maximum - z.verbeurd));
    const totaal = z.verbeurd + bedrag;
    const klaarMetMaximum = totaal >= v.maximum || v.eenheid === "ineens";
    const verbeuring = { controle: d.controle, op: moment, tot: moment, bedrag, ...(v.eenheid === "per-week" ? { weken } : {}) };
    return klaar([
      wijzig(zaak, { status: klaarMetMaximum ? "maximum-bereikt" : "invordering", verbeurd: totaal, verbeuringen: [...z.verbeuringen, verbeuring] }),
      klaarMetMaximum
        ? taak.open(zaak, "vervolg", { titel: `Maximum dwangsom bereikt: vervolg bepalen (bestuursdwang?) ${z.adres}`, team: "handhaving", handeling: h("afgerond") }, nu)
        : wekkers.zet(zaak, "hercontrole", tijd.eindeDag(tijd.weken(moment, 4))),
    ]);
  }

  if (soort === "zaak.gelegaliseerd")
    return klaar([wijzig(zaak, { status: "afgerond", resultaat: "gelegaliseerd", vergunning: d.vergunning, afgerond: nu,
      toelichting: `Gelegaliseerd met vergunning ${d.vergunning}.` }), ...stopWekkers, ...stopTaken,
      ...z.besluiten.map((b) => wijzig(b, { status: "uitgewerkt" }))]);

  if (soort === "zaak.afgerond")
    return klaar([wijzig(zaak, { status: "afgerond", resultaat: d.resultaat, toelichting: d.toelichting || "", afgerond: nu }), ...stopWekkers, ...stopTaken,
      ...z.besluiten.map((b) => wijzig(b, { status: "uitgewerkt" }))]);

  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const e = i.event, s = i.stand, nu = i.nu, subject = e.subject;
  if (!s) return null;

  // Een hercontrole bij een handhavingszaak is klaar: opgeheven of verbeurd.
  if (e.type === "nl.vng.toezicht.controle.afgerond") {
    if (!s.handhavingszaak) return null;
    const z = stand(s.handhavingszaak);
    if (!z || z.status !== "hercontrole") return null;
    const open = z.overtredingen.map(stand).filter((o) => o && !["opgeheven", "gelegaliseerd"].includes(o.status));
    if (!open.length) return { handelingen: [{ type: h("afgerond"), subject: s.handhavingszaak, data: { resultaat: "opgeheven", toelichting: `Bij de hercontrole van ${tijd.leesbaar(s.uitgevoerd)} waren alle overtredingen opgeheven.` } }] };
    return { handelingen: [{ type: h("dwangsom-verbeurd"), subject: s.handhavingszaak, data: { controle: subject } }] };
  }

  // Een vergunning op hetzelfde adres kan overtredingen legaliseren.
  if (e.type === "nl.vng.omgevingsvergunning.aanvraag.besloten") {
    if (s.uitkomst !== "verleend") return null;
    const uit = [];
    for (const z of query(Z, eq("adres", s.adres)).filter((z) => z.status !== "afgerond")) {
      const ovt = z.overtredingen.map((id) => [id, stand(id)]).filter(([, o]) => o && !["opgeheven", "gelegaliseerd"].includes(o.status));
      const gedekt = ovt.filter(([, o]) => (s.activiteiten || []).includes(o.thema));
      for (const [id] of gedekt) uit.push({ type: "nl.vng.toezicht.overtreding.gelegaliseerd", subject: id, data: { vergunning: subject } });
      if (gedekt.length && gedekt.length === ovt.length) uit.push({ type: h("gelegaliseerd"), subject: z._meta.subject, data: { vergunning: subject } });
    }
    return uit.length ? { handelingen: uit } : null;
  }

  const soort = soortVan(e.type, P), zaak = subject;
  if (soort === "zaak.gestart")
    return { handelingen: s.overtredingen.map((id) => ({ type: "nl.vng.toezicht.overtreding.in-handhaving", subject: id, data: { handhavingszaak: zaak } })) };
  if (soort === "zaak.voornemen-verzonden")
    return { handelingen: s.overtreders.map((x, n) => verstuur(zaak, "voornemen-" + n, x.partij, "Voornemen tot een last onder dwangsom",
      `Bij een controle op ${s.adres} zagen we een overtreding. We zijn van plan u een last onder dwangsom op te leggen: ${s.voornemen.last}\n\n` +
      `Doet u dat niet binnen ${s.voornemen.begunstigingsdagen} dagen na het besluit, dan verbeurt u ${euro(s.voornemen.bedrag)} ${s.voornemen.eenheid.replace("-", " ")}, tot ten hoogste ${euro(s.voornemen.maximum)}.\n\n` +
      `U kunt tot ${tijd.leesbaar(s.zienswijzeTot)} uw zienswijze geven (Awb 4:8).`, nu)) };
  if (soort === "zaak.besluit-vastgesteld")
    return { handelingen: s.besluiten.map((id, n) => { const b = stand(id); return verstuur(zaak, "besluit-" + n, b.voor, "Besluit: last onder dwangsom",
      `${b.last}\n\nDoe dit voor ${tijd.leesbaar(b.begunstigingTot)}. Daarna verbeurt u ${euro(b.bedrag)} ${b.eenheid.replace("-", " ")}, tot ten hoogste ${euro(b.maximum)}.\n\n${b.motivering}\n\n` +
      `Bent u het er niet mee eens, dan kunt u tot ${tijd.leesbaar(b.bezwaarTot)} bezwaar maken (besluit ${id}).`, nu); }) };
  if (soort === "zaak.dwangsom-verbeurd") {
    const v = s.verbeuringen[s.verbeuringen.length - 1];
    if (!v || !v.bedrag) return null;
    const n = s.verbeuringen.length;
    // Ieder besluit heeft zijn eigen last; de dwangsom is per aangeschreven overtreder.
    return { handelingen: s.besluiten.flatMap((id, k) => { const b = stand(id); return [
      { type: "nl.vng.betalingen.betaling.gevraagd", subject: `${zaak}/betaling/${n}-${k + 1}`,
        data: { zaak, voor: b.voor, bedrag: v.bedrag, omschrijving: `verbeurde dwangsom ${s.adres} (${n})`, termijnDagen: 42 } },
      verstuur(zaak, `verbeurd-${n}-${k + 1}`, b.voor, "U heeft een dwangsom verbeurd",
        `Bij de hercontrole van ${tijd.leesbaar(v.op)} was de overtreding niet opgeheven. U heeft ${euro(v.bedrag)} verbeurd (totaal ${euro(s.verbeurd)} van ten hoogste ${euro(s.maximum)}). We vorderen dit in met een invorderingsbeschikking (Awb 5:37).`, nu),
    ]; }) };
  }
  if (soort === "zaak.afgerond" || soort === "zaak.gelegaliseerd")
    return { handelingen: s.partijen.map((p, n) => verstuur(zaak, "afgerond-" + n, p, "De handhavingszaak is afgerond",
      s.resultaat === "gelegaliseerd" ? "De situatie is gelegaliseerd met een vergunning. Er volgen geen dwangsommen meer."
        : s.resultaat === "opgeheven" ? "De overtreding is opgeheven. Er volgen geen dwangsommen meer." : (s.toelichting || "De zaak is afgerond."), nu)) };
  return null;
}

function wekker(i) {
  const w = i.wekker, z = i.stand;
  if (!z || z.status === "afgerond") return null;
  if (w.naam === "zienswijzen" && z.status === "voornemen") return { handelingen: [{ type: h("zienswijzetermijn-voorbij"), subject: w.zaak, data: {} }] };
  if (w.naam === "begunstiging-bijna" && z.status === "begunstigingstermijn")
    return { handelingen: [verstuur(w.zaak, "begunstiging-bijna", "team:handhaving", "Begunstigingstermijn loopt af",
      `${z.adres}: de begunstigingstermijn eindigt ${tijd.leesbaar(z.begunstigingTot)}. Daarna volgt de hercontrole.`, i.nu)] };
  if ((w.naam === "begunstiging" && z.status === "begunstigingstermijn") || (w.naam === "hercontrole" && z.status === "invordering")) {
    const n = z.verbeuringen.length + 1;
    const open = z.overtredingen.filter((id) => { const o = stand(id); return o && !["opgeheven", "gelegaliseerd"].includes(o.status); });
    return { handelingen: [
      { type: h("hercontrole-gevraagd"), subject: w.zaak, data: {} },
      { type: "nl.vng.toezicht.controle.gepland", subject: `${w.zaak}/hercontrole/${n}`,
        data: { adres: z.adres, ...(z.punt ? { punt: z.punt } : {}), aanleiding: "hercontrole", handhavingszaak: w.zaak, hercontroleVan: open,
          omschrijving: `Hercontrole last onder dwangsom (${n})`, gepland: tijd.datum(tijd.werkdagen(i.nu, 1)) } },
    ] };
  }
  return null;
}

function mogelijk(i) {
  const z = i.stand;
  if (!z) return [P + "zienswijze.ingediend"];
  if (z.indiener) return [];
  if (z._meta && z._meta.type === P + "besluit") return [];
  const uit = [];
  if (z.status === "beoordelen") uit.push(h("geprioriteerd"), h("interventie-bepaald"), h("voornemen-verzonden"));
  if (z.status === "voornemen") uit.push(P + "zienswijze.ingediend");
  if (z.status === "besluitvorming") uit.push(h("besluit-voorgesteld"));
  if (z.status === "ter-vaststelling") uit.push(h("besluit-vastgesteld"), h("besluit-teruggestuurd"));
  if (z.status === "begunstigingstermijn") uit.push(h("begunstiging-verlengd"));
  if (z.status !== "afgerond") uit.push(h("afgerond"));
  return uit;
}

function vraag(i) {
  if (i.vraag !== "interventie") return { fout: "Onbekende vraag." };
  const d = i.data || {};
  if (!MATRIX[d.gevolgen] || !["1", "2", "3", "4"].includes(String(d.gedrag))) return { fout: "Geef gevolgen (A-D) en gedrag (1-4)." };
  return interventie(d.gevolgen, String(d.gedrag));
}
