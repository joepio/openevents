// Toezicht op de fysieke leefomgeving (Omgevingswet, Awb titel 5.2).
//
// Een controle is een eigen zaak: gepland bij een vergunning (na het besluit), bij een
// melding, in een project, of als hercontrole na een aanwijzing of een last. De
// toezichthouder bereidt voor met de vraag `voorbereiding` (wat is er bekend over dit
// object), voert uit op locatie en legt bevindingen per onderwerp van de checklist
// vast, met foto's en overtredingen. Dat mag offline: de app maakt het subject zelf
// (een UUID), zet `vastgelegdOp` op het moment van vastleggen en stuurt het later op;
// door de idempotente schrijfroute komt het precies een keer binnen.
//
// Een overtreding is een eigen resource met de LHSO-indeling (gevolgen A-D, gedrag 1-4)
// en een of meer overtreders. Een lichte overtreding kan ter plekke worden afgedaan met
// een aanwijzing en een hersteldatum: dan volgt vanzelf een hercontrole. Wat niet ter
// plekke is afgedaan, gaat bij het afronden naar de module handhaving. Die vraagt zelf
// weer hercontroles aan; wat daar wordt opgeheven, zet deze module op opgeheven.

const P = "nl.vng.toezicht.";
const C = P + "controle";
const O = P + "overtreding";
const h = (s) => P + "controle." + s;
const eq = (veld, waarde) => ({ op: "=", args: [{ property: veld }, waarde] });

// Onderwerpen die bij een activiteit horen: de checklist voor een controle bij een
// vergunning, als het team er zelf geen meegeeft. Een gemeente past deze lijst aan.
const ONDERWERPEN = {
  bouwen: [
    { onderwerp: "Bouwen volgens vergunde tekeningen", vraag: "Komen maatvoering en plaats overeen met de vergunde tekeningen?", verplicht: true },
    { onderwerp: "Constructieve veiligheid", vraag: "Zijn de constructieve onderdelen uitgevoerd zoals berekend?", verplicht: false },
  ],
  "rijksmonument": [
    { onderwerp: "Monumentale waarden", vraag: "Zijn de monumentale onderdelen ontzien zoals in de vergunning staat?", verplicht: true },
  ],
  splitsen: [
    { onderwerp: "Aantal woningen", vraag: "Is het aantal woningen gelijk aan wat is vergund?", verplicht: true },
    { onderwerp: "Brandscheiding tussen woningen", vraag: "Is er een brandwerende scheiding tussen de woningen?", verplicht: true },
  ],
  kappen: [{ onderwerp: "Herplant", vraag: "Is de herplantplicht nagekomen?", verplicht: false }],
  milieu: [{ onderwerp: "Milieuvoorschriften", vraag: "Worden de voorschriften voor geluid, geur en opslag nageleefd?", verplicht: true }],
};

function checklistBij(vergunning) {
  const a = vergunning ? stand(vergunning) : null;
  if (!a) return [];
  const uit = [];
  for (const act of a.activiteiten || []) for (const o of ONDERWERPEN[act] || []) if (!uit.some((x) => x.onderwerp === o.onderwerp)) uit.push(o);
  const b = a.besluit ? stand(a.besluit) : null;
  for (const v of (b && b.voorschriften) || []) uit.push({ onderwerp: "Voorschrift: " + v, vraag: "Wordt dit voorschrift nageleefd?", verplicht: true });
  return uit;
}

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, c = i.stand, nu = i.nu, zaak = e.subject;
  const soort = soortVan(e.type, P);

  if (soort === "controle.gepland") {
    if (c) return weiger("Deze controle bestaat al.");
    if (d.vastgelegdOp && d.vastgelegdOp > nu) return weiger("Vastgelegd op ligt in de toekomst.");
    const vergunning = d.vergunning ? stand(d.vergunning) : null;
    if (d.vergunning && !vergunning) return weiger("Die vergunning kennen we niet.");
    const checklist = (d.checklist && d.checklist.length) ? d.checklist : checklistBij(d.vergunning);
    for (const id of d.hercontroleVan || []) {
      const o = stand(id);
      if (!o || o._meta.type !== O) return weiger(`Overtreding ${id} bestaat niet.`);
      if (!checklist.some((x) => x.onderwerp === o.omschrijving)) checklist.push({ onderwerp: o.omschrijving, vraag: "Is deze overtreding opgeheven?", verplicht: true });
    }
    const terPlaatse = !!d.terPlaatse;
    const gepland = d.gepland || tijd.datum(d.vastgelegdOp || nu);
    const toezichthouder = d.toezichthouder || (terPlaatse ? i.actor.id : null);
    const omschrijving = d.omschrijving || (vergunning ? `Controle vergunning: ${vergunning.omschrijving}` : `Controle ${d.adres}`);
    return klaar([
      maak(zaak, C, {
        adres: d.adres, ...(d.nummeraanduiding ? { nummeraanduiding: d.nummeraanduiding } : {}), ...(d.punt ? { punt: d.punt } : {}), omschrijving, aanleiding: d.aanleiding,
        ...(d.vergunning ? { vergunning: d.vergunning } : {}), ...(d.handhavingszaak ? { handhavingszaak: d.handhavingszaak } : {}),
        hercontroleVan: d.hercontroleVan || [], themas: d.themas || [], checklist, gepland,
        ...(toezichthouder ? { behandelaar: toezichthouder } : {}), team: "toezicht",
        status: terPlaatse ? "in-uitvoering" : "gepland", terPlaatse,
        ...(d.vastgelegdOp ? { vastgelegdOp: d.vastgelegdOp, gesynchroniseerd: nu } : {}),
      }),
      taak.open(zaak, "uitvoeren", { titel: `${d.aanleiding === "hercontrole" ? "Hercontrole" : "Controle"}: ${d.adres}`, team: "toezicht",
        ...(toezichthouder ? { behandelaar: toezichthouder } : {}), handeling: h("uitgevoerd"), deadline: tijd.eindeDag(gepland + "T12:00:00Z") }, nu),
    ]);
  }

  if (soort.startsWith("overtreding.")) {
    const o = c;
    if (!o) return weiger("Deze overtreding bestaat niet.");
    if (soort === "overtreding.opgeheven") return klaar([wijzig(zaak, { status: "opgeheven", opgeheven: nu, ...(d.toelichting ? { toelichting: d.toelichting } : {}) })]);
    if (soort === "overtreding.in-handhaving") return klaar([wijzig(zaak, { status: "in-handhaving", handhavingszaak: d.handhavingszaak })]);
    if (soort === "overtreding.gelegaliseerd") return klaar([wijzig(zaak, { status: "gelegaliseerd", opgeheven: nu, ...(d.vergunning ? { vergunning: d.vergunning } : {}) })]);
  }

  if (!c) return weiger("Deze controle bestaat niet.");

  if (soort === "controle.uitgevoerd") {
    const moment = d.vastgelegdOp || nu;
    if (moment > nu) return weiger("Vastgelegd op ligt in de toekomst.");
    const beantwoord = new Set(d.bevindingen.map((b) => b.onderwerp));
    const mist = (c.checklist || []).filter((x) => x.verplicht && !beantwoord.has(x.onderwerp)).map((x) => x.onderwerp);
    if (mist.length) return weiger(`Vul ook in: ${mist.join(", ")}.`);
    const nietOk = d.bevindingen.filter((b) => b.antwoord === "voldoet-niet");
    const ovt = d.overtredingen || [];
    const opgeheven = d.opgeheven || [];
    for (const id of opgeheven) if (!(c.hercontroleVan || []).includes(id)) return weiger(`${id} hoort niet bij deze hercontrole.`);
    const blijft = (c.hercontroleVan || []).filter((id) => !opgeheven.includes(id));
    if (nietOk.length && !ovt.length && !blijft.length)
      return weiger(`Bij "voldoet niet" (${nietOk.map((b) => b.onderwerp).join(", ")}) hoort een overtreding.`);
    for (const o of ovt) {
      if (o.aanwijzing && !o.aanwijzing.herstelVoor) return weiger("Een aanwijzing ter plekke heeft een hersteldatum.");
      if (o.aanwijzing && ["C", "D"].includes(o.gevolgen)) return weiger(`"${o.omschrijving}" heeft ernstige gevolgen (${o.gevolgen}): dat handel je niet ter plekke af.`);
    }
    // Foto's houden hun eigen tijd en plek; ontbreken die, dan die van de controle.
    // De foto zelf blijft zoals hij is: geen verkleining of hercompressie.
    const fotos = (d.fotos || []).map((f) => ({ ...f, genomen: f.genomen || moment,
      ...(f.lon == null && c.punt ? { lon: c.punt[0], lat: c.punt[1] } : {}) }));
    const ids = ovt.map((_, n) => `${zaak}/overtreding/${n + 1}`);
    const commits = [
      wijzig(zaak, { status: "uitgevoerd", uitgevoerd: moment, bevindingen: d.bevindingen, fotos, overtredingen: ids, opgeheven,
        ...(d.gesproken ? { gesproken: d.gesproken } : {}), ...(d.naleefgedrag ? { naleefgedrag: d.naleefgedrag } : {}),
        ...(d.vastgelegdOp ? { vastgelegdOp: d.vastgelegdOp, gesynchroniseerd: nu } : {}),
        ...(c.behandelaar ? {} : { behandelaar: i.actor.id }) }),
      ...ovt.map((o, n) => maak(ids[n], O, {
        controle: zaak, adres: c.adres, omschrijving: o.omschrijving, thema: o.thema || (c.themas || [])[0] || "bouwen",
        ...(o.regel ? { regel: o.regel } : {}), gevolgen: o.gevolgen, gedrag: o.gedrag, overtreders: o.overtreders,
        partijen: o.overtreders.map((x) => x.partij), status: o.aanwijzing ? "aanwijzing" : "geconstateerd", geconstateerd: moment,
        ...(o.aanwijzing ? { aanwijzing: o.aanwijzing } : {}), fotos: fotos.filter((f) => f.onderwerp === o.omschrijving),
        ...(c.handhavingszaak ? { handhavingszaak: c.handhavingszaak } : {}),
      })),
      ...opgeheven.map((id) => wijzig(id, { status: "opgeheven", opgeheven: moment })),
      ...ovt.map((o, n) => (o.aanwijzing ? wekkers.zet(zaak, `aanwijzing-${n + 1}`, tijd.eindeDag(o.aanwijzing.herstelVoor + "T12:00:00Z"), { overtreding: ids[n] }) : null)),
      taak.klaar(zaak, "uitvoeren", nu),
      taak.open(zaak, "rapport", { titel: `Controlerapport opstellen: ${c.adres}`, team: "toezicht", behandelaar: c.behandelaar || i.actor.id, handeling: h("rapport-vastgesteld") }, nu),
    ];
    return klaar(commits);
  }

  if (soort === "controle.rapport-vastgesteld") {
    const rapport = rapportTekst(c, d.aanvulling, i.actor.id, nu);
    return klaar([
      maak(`${zaak}/rapport`, P + "rapport", { controle: zaak, titel: `Controlerapport ${c.adres}`, tekst: rapport, fotos: c.fotos || [],
        ondertekendDoor: i.actor.id, ondertekend: nu, ...(d.handtekening ? { handtekening: d.handtekening } : {}) }),
      wijzig(zaak, { status: "rapport", rapport: `${zaak}/rapport` }),
      taak.klaar(zaak, "rapport", nu),
      taak.open(zaak, "afronden", { titel: `Controle afronden: ${c.adres}`, team: "toezicht", behandelaar: c.behandelaar || i.actor.id, handeling: h("afgerond") }, nu),
    ]);
  }

  if (soort === "controle.afgerond") return klaar([wijzig(zaak, { status: "afgerond" }), taak.klaar(zaak, "afronden", nu)]);

  return weiger(`Onbekende handeling ${e.type}.`);
}

const UITKOMST = { voldoet: "voldoet", "voldoet-niet": "voldoet niet", nvt: "niet van toepassing" };

function rapportTekst(c, aanvulling, door, nu) {
  const regels = [
    `Controlerapport ${c.adres}`,
    `Datum controle: ${tijd.leesbaar(c.uitgevoerd)}${c.vastgelegdOp ? " (op locatie vastgelegd, later gesynchroniseerd)" : ""}`,
    `Aanleiding: ${c.aanleiding}${c.vergunning ? ` (vergunning ${c.vergunning})` : ""}${c.handhavingszaak ? ` (handhavingszaak ${c.handhavingszaak})` : ""}`,
    c.gesproken ? `Gesproken met: ${c.gesproken}` : null,
    "",
    "Bevindingen",
    ...(c.bevindingen || []).map((b) => `- ${b.onderwerp}: ${UITKOMST[b.antwoord]}${b.toelichting ? `. ${b.toelichting}` : ""}`),
  ];
  const ovt = (c.overtredingen || []).map(stand).filter(Boolean);
  if (ovt.length) {
    regels.push("", "Overtredingen");
    for (const o of ovt) {
      regels.push(`- ${o.omschrijving}${o.regel ? ` (${o.regel})` : ""}; LHSO ${o.gevolgen}${o.gedrag}; overtreders: ${o.overtreders.map((x) => `${x.naam || x.partij} (${x.rol})`).join(", ")}`);
      if (o.aanwijzing) regels.push(`  Aanwijzing ter plekke: ${o.aanwijzing.tekst}, hersteld voor ${o.aanwijzing.herstelVoor}.`);
    }
  }
  if ((c.opgeheven || []).length) regels.push("", `Opgeheven sinds de vorige controle: ${c.opgeheven.length}`);
  if ((c.fotos || []).length) regels.push("", `Foto's: ${c.fotos.length}, met tijd en plek, in originele kwaliteit bijgevoegd.`);
  if (c.naleefgedrag) regels.push("", `Naleefgedrag: ${c.naleefgedrag}`);
  if (aanvulling) regels.push("", aanvulling);
  regels.push("", `Opgemaakt en ondertekend door ${door} op ${tijd.leesbaar(nu)}.`);
  return regels.filter((r) => r !== null).join("\n");
}

function reageer(i) {
  const e = i.event, c = i.stand, zaak = e.subject;
  if (!c) return null;
  if (e.type === h("afgerond")) {
    if (c.handhavingszaak) return null; // de handhavingszaak reageert zelf op de hercontrole
    // Nieuw geconstateerd, of een aanwijzing die bij de hercontrole niet is nageleefd.
    const open = [
      ...(c.overtredingen || []).map((id) => [id, stand(id)]).filter(([, o]) => o && o.status === "geconstateerd"),
      ...(c.hercontroleVan || []).map((id) => [id, stand(id)]).filter(([, o]) => o && o.status === "aanwijzing"),
    ].map(([id]) => id);
    if (!open.length) return null;
    return { handelingen: [{ type: "nl.vng.handhaving.zaak.gestart", subject: `${zaak}/handhaving`, data: { controle: zaak, overtredingen: open } }] };
  }
  return null;
}

function wekker(i) {
  const w = i.wekker;
  if (!w.naam.startsWith("aanwijzing-")) return null;
  const id = (w.gegevens || {}).overtreding;
  const o = id ? stand(id) : null;
  if (!o || o.status !== "aanwijzing") return null;
  const c = stand(o.controle);
  return { handelingen: [{ type: h("gepland"), subject: `${o.controle}/hercontrole/${w.naam.slice(11)}`,
    data: { adres: o.adres, ...(c && c.nummeraanduiding ? { nummeraanduiding: c.nummeraanduiding } : {}), ...(c && c.punt ? { punt: c.punt } : {}), aanleiding: "hercontrole", hercontroleVan: [id],
      omschrijving: `Hercontrole aanwijzing: ${o.omschrijving}`, gepland: tijd.datum(tijd.werkdagen(i.nu, 2)), themas: [o.thema] } }] };
}

function mogelijk(i) {
  const c = i.stand;
  if (!c) return [h("gepland")];
  if (c.controle) return ["geconstateerd", "aanwijzing", "in-handhaving"].includes(c.status) ? [P + "overtreding.opgeheven"] : [];
  if (c.status === "gepland" || c.status === "in-uitvoering") return [h("uitgevoerd")];
  if (c.status === "uitgevoerd") return [h("rapport-vastgesteld")];
  if (c.status === "rapport") return [h("afgerond")];
  return [];
}

// Wat er over een object bekend is, voor de toezichthouder vooraf of op locatie.
function vraag(i) {
  if (i.vraag !== "voorbereiding") return { fout: "onbekende vraag" };
  const d = i.data || {};
  const c = d.controle ? stand(d.controle) : null;
  const adres = (c && c.adres) || d.adres;
  if (!adres) return { fout: "geef een controle of een adres" };
  const vergunningen = query("nl.vng.omgevingsvergunning.aanvraag", eq("adres", adres)).map((a) => {
    const b = a.besluit ? stand(a.besluit) : null;
    return { zaak: a._meta.subject, omschrijving: a.omschrijving, activiteiten: a.activiteiten, status: a.status,
      ...(b ? { besluit: a.besluit, uitkomst: b.uitkomst, datum: b.datum, voorschriften: b.voorschriften || [] } : {}),
      stukken: (a.bijlagen || []).map((x) => ({ id: x.id, naam: x.naam })) };
  });
  const controles = query(C, eq("adres", adres)).filter((x) => !c || x._meta.subject !== d.controle)
    .map((x) => ({ zaak: x._meta.subject, status: x.status, uitgevoerd: x.uitgevoerd || null, naleefgedrag: x.naleefgedrag || null }));
  const overtredingen = query(O, eq("adres", adres)).filter((o) => !["opgeheven", "gelegaliseerd"].includes(o.status))
    .map((o) => ({ id: o._meta.subject, omschrijving: o.omschrijving, status: o.status, lhso: o.gevolgen + o.gedrag }));
  const handhaving = query("nl.vng.handhaving.zaak", eq("adres", adres)).map((z) => ({ zaak: z._meta.subject, status: z.status, strategie: (z.interventie || {}).strategie }));
  const na = (c && c.nummeraanduiding) || d.nummeraanduiding;
  const object = na ? stand(na) : null;
  return {
    adres, ...(c ? { checklist: c.checklist, themas: c.themas, punt: c.punt || null } : {}),
    object: object ? { nummeraanduiding: object._meta.subject, gebruiksdoel: object.gebruiksdoel || null, oppervlakte: object.oppervlakte || null,
      bouwjaar: object.bouwjaar || null, monument: object.monument || null, punt: object.punt || null } : null,
    vergunningen, controles, overtredingen, handhaving,
  };
}
