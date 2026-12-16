// Kwijtschelding van gemeentelijke belastingen (Invorderingswet 1990 art. 26,
// Uitvoeringsregeling Invorderingswet 1990, gemeentelijke regeling op grond van
// art. 255 Gemeentewet).
//
// - Verzoek per aanslag. Tijdens de behandeling staat de invordering stil.
// - Met toestemming eerst de geautomatiseerde toets (Inlichtingenbureau). Positief:
//   meteen volledig kwijtschelden. Anders beoordeelt het team belastingen.
// - Beoordelen: betalingscapaciteit = inkomen min kosten van bestaan en woonlasten,
//   80% daarvan over twaalf maanden. Vermogen boven de grens: afwijzen.
// - Aanvullen met een hersteltermijn (Awb 4:5); niets ontvangen: buiten behandeling.
// - Besluit met administratief beroep. Bij gedeeltelijke kwijtschelding vraagt de
//   module een betaling voor de rest (module betaling).
//
// DEMOWAARDEN: de normbedragen, de termijn van drie maanden en de beslistermijn van
// acht weken zijn niet juridisch getoetst en niet van een echte gemeente. Een
// gemeente zet hier haar eigen regeling neer.

const P = "nl.vng.kwijtschelding.";
const V = P + "verzoek";
const h = (s) => V + "." + s;

const NORM = {
  // kosten van bestaan per maand zonder woonlasten, in centen (demo)
  kosten: { alleenstaand: 95000, "alleenstaande-ouder": 120000, samenwonend: 135000 },
  // vermogen dat u mag houden, in centen (demo)
  vermogen: { alleenstaand: 250000, "alleenstaande-ouder": 300000, samenwonend: 350000 },
  aandeel: 0.8,
  verzoekBinnenMaanden: 3,
  beslisWeken: 8,
  herstelWeken: 2,
  toetsWerkdagen: 2,
};

// Dezelfde berekening voor het besluit en voor de vraag vooraf.
function bereken(bedrag, hh) {
  const kosten = NORM.kosten[hh.samenstelling];
  const grens = NORM.vermogen[hh.samenstelling];
  const perMaand = Math.max(0, hh.nettoInkomen - kosten - hh.woonlasten);
  const capaciteit = Math.floor(perMaand * 12 * NORM.aandeel);
  if (hh.vermogen > grens)
    return { uitkomst: "afgewezen", kwijtgescholden: 0, teBetalen: bedrag, capaciteit, reden: `Uw vermogen is hoger dan ${euro(grens)}.` };
  const kwijt = Math.max(0, bedrag - capaciteit);
  const uitkomst = kwijt === bedrag ? "geheel" : kwijt > 0 ? "gedeeltelijk" : "afgewezen";
  const reden = uitkomst === "afgewezen"
    ? `U kunt in een jaar ${euro(capaciteit)} missen; dat is genoeg voor de aanslag.`
    : `U kunt in een jaar ${euro(capaciteit)} missen.`;
  return { uitkomst, kwijtgescholden: kwijt, teBetalen: bedrag - kwijt, capaciteit, reden };
}

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, v = i.stand, nu = i.nu, zaak = e.subject;
  const soort = soortVan(e.type, V + ".");
  const rol = (i.actor.claims || {}).rol;

  if (soort === "ingediend") {
    if (v) return weiger("Dit verzoek bestaat al.");
    const inwoner = rol === "kcc" ? d.namens : i.actor.id;
    if (!inwoner) return weiger("Voor wie is het verzoek? (namens)");
    if (nu > tijd.eindeDag(tijd.maanden(d.dagtekening + "T00:00:00.000Z", NORM.verzoekBinnenMaanden)))
      return weiger(`Een verzoek kan tot ${NORM.verzoekBinnenMaanden} maanden na de datum op de aanslag.`);
    const lopend = query(V, `inwoner = '${inwoner}' AND aanslag = '${d.aanslag}'`)
      .filter((x) => !["ingetrokken", "buiten-behandeling"].includes(x.status));
    if (lopend.length) return weiger("Voor deze aanslag loopt al een verzoek.");
    if (!d.toestemmingToets && !d.huishouden) return weiger("Geef toestemming voor de automatische toets, of vul uw inkomen en vermogen in.");
    const beslisTot = tijd.eindeDag(tijd.weken(nu, NORM.beslisWeken));
    const toets = !!d.toestemmingToets;
    return klaar([
      maak(zaak, V, {
        inwoner, aanslag: d.aanslag, dagtekening: d.dagtekening, bedrag: d.bedrag,
        status: toets ? "toets" : "in-behandeling", ingediend: nu, beslisTot,
        toestemmingToets: toets, invorderingOpgeschort: true, team: "belastingen",
        ...(d.huishouden ? { huishouden: d.huishouden } : {}),
      }),
      toets
        ? wekkers.zet(zaak, "toets", tijd.werkdagen(nu, NORM.toetsWerkdagen))
        : taak.open(zaak, "beoordelen", { titel: `Kwijtschelding beoordelen (${d.aanslag})`, team: "belastingen", handeling: h("besloten"), deadline: beslisTot }, nu),
      wekkers.zet(zaak, "beslissen", beslisTot),
    ]);
  }
  if (!v) return weiger("Dit verzoek bestaat niet.");
  if (["besloten", "ingetrokken", "buiten-behandeling"].includes(v.status)) return weiger(`Het verzoek is ${v.status}.`);

  if (soort === "toets-uitgevoerd") {
    if (v.status !== "toets") return weiger("De toets is al gedaan of niet gevraagd.");
    if (d.uitkomst === "kwijtschelding")
      return besluit(i, v, { uitkomst: "geheel", kwijtgescholden: v.bedrag, teBetalen: 0, reden: "Uit de automatische toets blijkt dat u recht heeft op kwijtschelding." },
        "Geautomatiseerde kwijtscheldingstoets", [wijzig(zaak, { toets: d.uitkomst }), wekkers.annuleer(zaak, "toets")]);
    return klaar([
      wijzig(zaak, { toets: d.uitkomst, status: "in-behandeling" }),
      wekkers.annuleer(zaak, "toets"),
      taak.open(zaak, "beoordelen", { titel: `Kwijtschelding beoordelen (${v.aanslag})`, team: "belastingen", handeling: h("besloten"), deadline: v.beslisTot }, nu),
    ]);
  }
  if (soort === "aanvulling-gevraagd") {
    if (v.status === "toets") return weiger("Wacht eerst de automatische toets af.");
    const herstelTot = tijd.eindeDag(tijd.weken(nu, NORM.herstelWeken));
    return klaar([
      wijzig(zaak, { status: "onvolledig", aanvulling: d.wat, herstelTot, behandelaar: i.actor.id }),
      taak.klaar(zaak, "beoordelen", nu),
      taak.open(zaak, "aanvullen", { titel: `Vul uw verzoek om kwijtschelding aan: ${d.wat}`, voor: v.inwoner, handeling: h("aangevuld"), deadline: herstelTot }, nu),
      wekkers.zet(zaak, "herstel", herstelTot),
    ]);
  }
  if (soort === "aangevuld") {
    if (v.status !== "onvolledig") return weiger("Er is geen aanvulling gevraagd.");
    return klaar([
      wijzig(zaak, { status: "in-behandeling", huishouden: d.huishouden, aanvulling: null, herstelTot: null }),
      taak.klaar(zaak, "aanvullen", nu), wekkers.annuleer(zaak, "herstel"),
      taak.open(zaak, "beoordelen", { titel: `Aanvulling beoordelen (${v.aanslag})`, team: "belastingen", handeling: h("besloten"), deadline: v.beslisTot }, nu),
    ]);
  }
  if (soort === "besloten") {
    if (v.status !== "in-behandeling") return weiger(v.status === "onvolledig" ? "Wacht op de aanvulling of stel buiten behandeling." : "Wacht eerst de automatische toets af.");
    if (!v.huishouden && !d.afwijzen) return weiger("Zonder gegevens over inkomen en vermogen kan de berekening niet: vraag om aanvulling.");
    const b = d.afwijzen
      ? { uitkomst: "afgewezen", kwijtgescholden: 0, teBetalen: v.bedrag, reden: d.motivering }
      : bereken(v.bedrag, v.huishouden);
    return besluit(i, v, { ...b, motivering: d.motivering }, "Beoordeling betalingscapaciteit", [taak.klaar(zaak, "beoordelen", nu)]);
  }
  if (soort === "ingetrokken") {
    return klaar([
      wijzig(zaak, { status: "ingetrokken", invorderingOpgeschort: false }),
      ...afsluiten(zaak),
    ]);
  }
  if (soort === "buiten-behandeling") {
    if (v.status !== "onvolledig") return weiger("Buiten behandeling kan alleen als een aanvulling uitblijft.");
    return klaar([
      wijzig(zaak, { status: "buiten-behandeling", invorderingOpgeschort: false }),
      ...afsluiten(zaak),
    ]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

const afsluiten = (zaak) => [
  taak.vervalt(zaak, "beoordelen"), taak.vervalt(zaak, "aanvullen"),
  wekkers.annuleer(zaak, "toets"), wekkers.annuleer(zaak, "herstel"), wekkers.annuleer(zaak, "beslissen"),
];

function besluit(i, v, b, grondslag, extra) {
  const zaak = i.handeling.subject, id = `${zaak}/besluit`;
  return klaar([
    ...extra,
    maak(id, P + "besluit", {
      zaak, voor: v.inwoner, uitkomst: b.uitkomst, kwijtgescholden: b.kwijtgescholden, teBetalen: b.teBetalen,
      ...(b.capaciteit != null ? { berekening: { capaciteit: b.capaciteit } } : {}),
      motivering: b.motivering || b.reden, grondslag, datum: i.nu, rechtsmiddel: "administratief beroep",
    }),
    wijzig(zaak, { status: "besloten", besluit: id, invorderingOpgeschort: false }),
    ...afsluiten(zaak),
  ]);
}

function reageer(i) {
  const e = i.event, v = i.stand, zaak = e.subject;
  if (!v || !v.aanslag) return null;
  const soort = soortVan(e.type, V + ".");
  if (soort === "ingediend")
    return { handelingen: [
      verstuur(zaak, "ontvangen", v.inwoner, "We hebben uw verzoek om kwijtschelding ontvangen",
        `Het gaat om aanslag ${v.aanslag} (${euro(v.bedrag)}). U hoeft voorlopig niet te betalen: we sturen geen aanmaning zolang we uw verzoek behandelen. U hoort uiterlijk ${tijd.leesbaar(v.beslisTot)} van ons.`, i.nu),
      verstuur(zaak, "opschorten", "team:invordering", "Invordering opschorten",
        `Verzoek om kwijtschelding voor aanslag ${v.aanslag}: invordering stilzetten tot het besluit.`, i.nu),
    ] };
  if (soort === "aanvulling-gevraagd")
    return { handelingen: [verstuur(zaak, "aanvulling", v.inwoner, "We hebben meer gegevens nodig",
      `${v.aanvulling}\n\nStuur dit voor ${tijd.leesbaar(v.herstelTot)}. Anders kunnen we uw verzoek niet behandelen.`, i.nu)] };
  if (["besloten", "toets-uitgevoerd"].includes(soort) && v.status === "besloten") {
    const b = stand(v.besluit);
    const tekst = {
      geheel: `U krijgt kwijtschelding voor het hele bedrag van ${euro(b.kwijtgescholden)}. U hoeft niets te betalen.`,
      gedeeltelijk: `U krijgt ${euro(b.kwijtgescholden)} kwijtgescholden. U betaalt nog ${euro(b.teBetalen)}; daarvoor krijgt u een betaalverzoek.`,
      afgewezen: `U krijgt geen kwijtschelding. ${b.motivering}`,
    }[b.uitkomst];
    const uit = [
      verstuur(zaak, "besluit", v.inwoner, "Besluit op uw verzoek om kwijtschelding",
        `${tekst}\n\nNiet eens? U kunt binnen zes weken administratief beroep instellen.`, i.nu),
      verstuur(zaak, "hervatten", "team:invordering", "Invordering hervatten",
        `Aanslag ${v.aanslag}: ${b.uitkomst}, nog te betalen ${euro(b.teBetalen)}.`, i.nu),
    ];
    if (b.uitkomst === "gedeeltelijk")
      uit.push({ type: "nl.vng.betalingen.betaling.gevraagd", subject: `${zaak}/betaling/rest`, data: {
        zaak, voor: v.inwoner, bedrag: b.teBetalen, omschrijving: `restant aanslag ${v.aanslag} na kwijtschelding`, termijnDagen: 30 } });
    return { handelingen: uit };
  }
  if (["ingetrokken", "buiten-behandeling"].includes(soort))
    return { handelingen: [
      verstuur(zaak, soort, v.inwoner, soort === "ingetrokken" ? "Uw verzoek is ingetrokken" : "We behandelen uw verzoek niet",
        soort === "ingetrokken" ? `U heeft uw verzoek voor aanslag ${v.aanslag} ingetrokken. De betaaltermijnen lopen weer.`
          : `We hebben de gevraagde gegevens niet ontvangen. De betaaltermijnen voor aanslag ${v.aanslag} lopen weer. U kunt opnieuw een verzoek doen.`, i.nu),
      verstuur(zaak, "hervatten", "team:invordering", "Invordering hervatten", `Aanslag ${v.aanslag}: verzoek ${v.status}.`, i.nu),
    ] };
  return null;
}

function wekker(i) {
  const w = i.wekker, v = i.stand;
  if (!v) return null;
  if (w.naam === "toets" && v.status === "toets")
    return { handelingen: [{ type: h("toets-uitgevoerd"), subject: w.zaak, data: { uitkomst: "onbekend" } }] };
  if (w.naam === "herstel" && v.status === "onvolledig")
    return { handelingen: [{ type: h("buiten-behandeling"), subject: w.zaak, data: { reden: "hersteltermijn verstreken" } }] };
  if (w.naam === "beslissen" && !["besloten", "ingetrokken", "buiten-behandeling"].includes(v.status))
    return { handelingen: [verstuur(w.zaak, "beslistermijn", "team:belastingen", "Beslistermijn kwijtschelding verstreken",
      `Verzoek ${w.zaak} (aanslag ${v.aanslag}): beslissen had voor ${tijd.leesbaar(v.beslisTot)} gemoeten.`, i.nu)] };
  return null;
}

function mogelijk(i) {
  const v = i.stand;
  if (!v) return [h("ingediend")];
  if (v.status === "toets") return [h("toets-uitgevoerd"), h("ingetrokken")];
  if (v.status === "in-behandeling") return [h("besloten"), h("aanvulling-gevraagd"), h("ingetrokken")];
  if (v.status === "onvolledig") return [h("aangevuld"), h("buiten-behandeling"), h("ingetrokken")];
  return [];
}

function vraag(i) {
  if (i.vraag !== "berekening") return { fout: "Onbekende vraag." };
  const d = i.data || {};
  if (!d.huishouden || !d.bedrag) return { fout: "Geef bedrag en huishouden." };
  const b = bereken(d.bedrag, d.huishouden);
  return { ...b, demowaarden: true };
}
