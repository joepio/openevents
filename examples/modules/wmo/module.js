// Wmo 2015: van hulpvraag tot ondersteuning.
//
// - Melding: onderzoek binnen zes weken (art. 2.3.2 lid 1). De inwoner mag binnen
//   zeven dagen een persoonlijk plan sturen (lid 2). Het verslag gaat naar de inwoner
//   (lid 8).
// - Aanvraag: na het verslag, of als het onderzoek niet op tijd klaar is (2.3.5 lid 2).
//   Beschikken binnen twee weken (2.3.5 lid 1).
// - Toewijzing: per product, in natura bij een aanbieder (die alleen de toewijzing
//   ziet, zoals iWmo 301) of als pgb. De aanbieder meldt start en stop (305/307).
// - Herindicatie: acht weken voor het einde een taak voor het Wmo-team.

const P = "nl.vng.wmo.";
const M = P + "melding";
const h = (s) => P + "melding." + s;

const zonder = (o, k) => { const { [k]: _, ...rest } = o; return rest; };

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, m = i.stand, nu = i.nu, zaak = e.subject;
  const soort = soortVan(e.type, P);
  const rol = (i.actor.claims || {}).rol;

  if (soort === "toewijzing.gestart" || soort === "toewijzing.gestopt") {
    if (!m) return weiger("Deze toewijzing bestaat niet.");
    if (soort === "toewijzing.gestart") {
      if (m.status !== "toegewezen") return weiger(`De zorg is al ${m.status}.`);
      if (d.op < tijd.datum(m.van) || d.op > tijd.datum(m.tot)) return weiger("De start valt buiten de toewijzing.");
      return klaar([wijzig(zaak, { status: "gestart", gestart: d.op })]);
    }
    if (m.status !== "gestart") return weiger("De zorg is niet gestart.");
    return klaar([wijzig(zaak, { status: "gestopt", gestopt: d.op, reden: d.reden }), wekkers.annuleer(zaak, "herindicatie")]);
  }

  if (soort === "melding.gedaan") {
    if (m) return weiger("Deze melding bestaat al.");
    const inwoner = rol === "kcc" ? d.namens : i.actor.id;
    if (!inwoner) return weiger("Voor wie is de melding? (namens)");
    const onderzoekTot = tijd.eindeDag(tijd.weken(nu, 6));
    return klaar([
      maak(zaak, M, { inwoner, hulpvraag: d.hulpvraag, gegevens: zonder(zonder(d, "namens"), "hulpvraag"), status: "onderzoek", gemeld: nu, onderzoekTot, team: "wmo" }),
      taak.open(zaak, "gesprek", { titel: "Plan een keukentafelgesprek", team: "wmo", handeling: h("gesprek-gepland"), deadline: tijd.weken(nu, 2) }, nu),
      taak.open(zaak, "plan", { titel: "Wilt u een persoonlijk plan sturen? (mag, hoeft niet)", voor: inwoner, handeling: h("persoonlijk-plan"), deadline: tijd.eindeDag(tijd.dagen(nu, 7)) }, nu),
      wekkers.zet(zaak, "plan", tijd.eindeDag(tijd.dagen(nu, 7))),
      wekkers.zet(zaak, "onderzoek", onderzoekTot),
    ]);
  }
  if (!m) return weiger("Deze melding bestaat niet.");
  if (["besloten", "ingetrokken"].includes(m.status) && soort !== "melding.besloten") return weiger(`De melding is ${m.status}.`);

  if (soort === "melding.persoonlijk-plan") {
    if (m.status !== "onderzoek") return weiger("Het onderzoek is al klaar.");
    if (nu > tijd.eindeDag(tijd.dagen(m.gemeld, 7))) return weiger("Een persoonlijk plan kan binnen zeven dagen na de melding (art. 2.3.2 lid 2). Bespreek het in het gesprek.");
    return klaar([wijzig(zaak, { persoonlijkPlan: d.plan }), taak.klaar(zaak, "plan", nu), wekkers.annuleer(zaak, "plan")]);
  }
  if (soort === "melding.gesprek-gepland") {
    if (m.status !== "onderzoek") return weiger("Het onderzoek is al klaar.");
    if (d.op <= nu) return weiger("Plan het gesprek in de toekomst.");
    return klaar([
      wijzig(zaak, { gesprek: d.op, consulent: i.actor.id }),
      taak.klaar(zaak, "gesprek", nu),
      taak.open(zaak, "onderzoek", { titel: "Onderzoek afronden en verslag sturen", team: "wmo", handeling: h("onderzoek-afgerond"), deadline: m.onderzoekTot }, nu),
    ]);
  }
  if (soort === "melding.onderzoek-afgerond") {
    if (m.status !== "onderzoek") return weiger("Het onderzoek is al afgerond.");
    if (!m.gesprek) return weiger("Eerst een gesprek met de inwoner (art. 2.3.2 lid 4).");
    return klaar([
      wijzig(zaak, { status: "verslag-verstuurd", verslag: d.verslag, advies: d.advies }),
      taak.klaar(zaak, "onderzoek", nu), wekkers.annuleer(zaak, "onderzoek"),
      taak.open(zaak, "aanvragen", { titel: "Vraag de ondersteuning aan die in het verslag staat", voor: m.inwoner, handeling: h("aanvraag-ingediend") }, nu),
    ]);
  }
  if (soort === "melding.aanvraag-ingediend") {
    const telaat = m.status === "onderzoek" && nu > m.onderzoekTot;
    if (m.status !== "verslag-verstuurd" && !telaat)
      return weiger(`Aanvragen kan na het verslag, of als het onderzoek niet binnen zes weken klaar is (na ${tijd.leesbaar(m.onderzoekTot)}).`);
    const beslisTot = tijd.eindeDag(tijd.weken(nu, 2));
    return klaar([
      wijzig(zaak, { status: "aanvraag", aanvraagOp: nu, beslisTot, aanvraagToelichting: d.toelichting || "" }),
      ...(m.status === "verslag-verstuurd" ? [taak.klaar(zaak, "aanvragen", nu)] : [taak.vervalt(zaak, "onderzoek")]),
      taak.open(zaak, "beschikken", { titel: "Beschikken op de aanvraag", team: "wmo", handeling: h("besloten"), deadline: beslisTot }, nu),
      wekkers.zet(zaak, "beslissen", beslisTot),
    ]);
  }
  if (soort === "melding.besloten") {
    if (m.status !== "aanvraag") return weiger("Beschikken kan op een aanvraag.");
    const producten = d.producten || [];
    if (d.uitkomst !== "afgewezen" && !producten.length) return weiger("Welke ondersteuning wordt toegekend? (producten)");
    for (const p of producten) {
      if (p.vorm === "zin" && !p.aanbieder) return weiger(`Zorg in natura (${p.product}) heeft een aanbieder nodig.`);
      if (p.vorm === "pgb" && !p.budget) return weiger(`Een pgb (${p.product}) heeft een budget nodig.`);
    }
    const besluit = `${zaak}/besluit`;
    const van = tijd.datum(nu) + "T00:00:00.000Z";
    const commits = [
      maak(besluit, P + "besluit", { zaak, voor: m.inwoner, uitkomst: d.uitkomst, producten, motivering: d.motivering, datum: nu, rechtsmiddel: "bezwaar" }),
      wijzig(zaak, { status: "besloten", besluit }),
      taak.klaar(zaak, "beschikken", nu), wekkers.annuleer(zaak, "beslissen"),
    ];
    producten.forEach((p, n) => {
      const id = `${zaak}/toewijzing/${n + 1}`;
      const tot = tijd.eindeDag(tijd.dagen(tijd.maanden(van, p.maanden), -1));
      commits.push(maak(id, P + "toewijzing", {
        zaak, client: m.inwoner, product: p.product, omvang: p.omvang || "", vorm: p.vorm,
        ...(p.vorm === "zin" ? { aanbieder: p.aanbieder } : { budget: p.budget }),
        van, tot, status: p.vorm === "pgb" ? "gestart" : "toegewezen",
      }));
      commits.push(wekkers.zet(id, "herindicatie", tijd.weken(tot, -8)));
    });
    return klaar(commits);
  }
  if (soort === "melding.ingetrokken") {
    return klaar([wijzig(zaak, { status: "ingetrokken" }), wekkers.annuleer(zaak, "onderzoek"), wekkers.annuleer(zaak, "plan"), taak.vervalt(zaak, "gesprek")]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const e = i.event, m = i.stand, zaak = e.subject;
  if (!m) return null;
  const soort = soortVan(e.type, P);
  if (soort === "melding.gedaan")
    return { handelingen: [verstuur(zaak, "ontvangen", m.inwoner, "We hebben uw hulpvraag ontvangen",
      `Een consulent neemt contact met u op voor een gesprek. Binnen zes weken (voor ${tijd.leesbaar(m.onderzoekTot)}) weet u wat er mogelijk is. U mag binnen zeven dagen een persoonlijk plan sturen.`, i.nu)] };
  if (soort === "melding.gesprek-gepland")
    return { handelingen: [verstuur(zaak, "gesprek", m.inwoner, "Uitnodiging voor een gesprek",
      `We komen graag met u praten op ${tijd.leesbaar(m.gesprek)}. U mag iemand meenemen, en gratis cliëntondersteuning krijgen.`, i.nu)] };
  if (soort === "melding.onderzoek-afgerond")
    return { handelingen: [verstuur(zaak, "verslag", m.inwoner, "Het verslag van ons gesprek",
      `${m.verslag}\n\nWat we adviseren: ${m.advies.map((a) => a.product).join(", ")}. Bent u het eens, vraag het dan aan.`, i.nu)] };
  if (soort === "melding.besloten") {
    const b = stand(m.besluit);
    const uit = [verstuur(zaak, "beschikking", m.inwoner, "Uw beschikking Wmo", `${b.uitkomst}. ${b.motivering}\n\nNiet eens? U kunt binnen zes weken bezwaar maken.`, i.nu)];
    const toewijzingen = query(P + "toewijzing", `zaak = '${zaak}'`);
    if (toewijzingen.some((t) => t.vorm === "zin"))
      uit.push(verstuur(zaak, "cak", "urn:cak", "Start eigen bijdrage", `Cliënt ${m.inwoner} krijgt maatwerkvoorzieningen vanaf ${tijd.leesbaar(i.nu)}.`, i.nu));
    return { handelingen: uit };
  }
  return null;
}

function wekker(i) {
  const w = i.wekker, m = i.stand;
  if (!m) return null;
  if (w.naam === "plan" && m.status === "onderzoek") return { handelingen: [taak.handeling(taak.vervalt(w.zaak, "plan"))] };
  if (w.naam === "onderzoek" && m.status === "onderzoek")
    return { handelingen: [
      verstuur(w.zaak, "onderzoek-te-laat", m.inwoner, "Ons onderzoek duurt langer dan zes weken",
        "Het spijt ons. U mag nu al een aanvraag doen; dan beslissen we binnen twee weken (art. 2.3.5 lid 2).", i.nu),
      taak.handeling(taak.open(w.zaak, "aanvragen", { titel: "U kunt nu een aanvraag doen", voor: m.inwoner, handeling: h("aanvraag-ingediend") }, i.nu)),
    ] };
  if (w.naam === "beslissen" && m.status === "aanvraag")
    return { handelingen: [verstuur(w.zaak, "beslistermijn", "team:wmo", "Beslistermijn Wmo verstreken", `Aanvraag ${w.zaak}: beschikken had voor ${tijd.leesbaar(m.beslisTot)} gemoeten.`, i.nu)] };
  if (w.naam === "herindicatie" && m.status && ["toegewezen", "gestart"].includes(m.status))
    return { handelingen: [taak.handeling(taak.open(m.zaak, "herindicatie-" + w.zaak.split("/").pop(), {
      titel: `Herindicatie: ${m.product} loopt af op ${tijd.leesbaar(m.tot)}`, team: "wmo", deadline: m.tot, onderwerp: w.zaak,
    }, i.nu))] };
  return null;
}

function mogelijk(i) {
  const m = i.stand;
  if (!m) return [h("gedaan")];
  if (m.product) return { toegewezen: [P + "toewijzing.gestart"], gestart: m.vorm === "zin" ? [P + "toewijzing.gestopt"] : [] }[m.status] || [];
  const uit = [];
  if (m.status === "onderzoek") {
    uit.push(m.gesprek ? h("onderzoek-afgerond") : h("gesprek-gepland"), h("ingetrokken"));
    if (i.nu <= tijd.eindeDag(tijd.dagen(m.gemeld, 7)) && !m.persoonlijkPlan) uit.push(h("persoonlijk-plan"));
    if (i.nu > m.onderzoekTot) uit.push(h("aanvraag-ingediend"));
  }
  if (m.status === "verslag-verstuurd") uit.push(h("aanvraag-ingediend"), h("ingetrokken"));
  if (m.status === "aanvraag") uit.push(h("besloten"));
  return uit;
}

// Voorinvullen: naam en adres van de invuller uit de BRP (vast).
function vraag(i) {
  if (i.vraag !== "voorinvullen") return { fout: "Onbekende vraag." };
  const p = brp.persoon(i.actor.id);
  if (!p) return { antwoorden: {}, bronnen: {} };
  const adres = p.adres && stand(p.adres);
  const aanvrager = { naam: p.naam, ...(adres ? { adres: bag.alsAdres(adres) } : {}) };
  return { antwoorden: { aanvrager, voorWie: "mezelf" }, bronnen: { "/aanvrager": { bron: "BRP", wijzigbaar: false } } };
}
