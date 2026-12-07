// Bezwaar volgens de Algemene wet bestuursrecht, als module van OpenEvents.
//
// Het profiel nl.vng.bezwaar zegt wat er is en wie wat mag. Deze module zegt wat er
// gebeurt: termijnen uitrekenen, horen afdwingen, verdagen begrenzen, berichten sturen
// en wekkers zetten. Dat is logica die in een zaaktype of BPMN-schema niet past.
//
// Drie haken, elk JSON erin, JSON eruit (docs/modules.md):
//   beslis(i)   een handeling komt binnen: geef de commits, of { weiger: "reden" }
//   reageer(i)  er is iets gebeurd: geef nieuwe handelingen (berichten)
//   wekker(i)   een moment dat de module vroeg, is daar
//
// De klok is die van de host (i.nu, en Date.now() geeft hetzelfde): zelfde invoer,
// zelfde uitkomst.

const P = "nl.vng.bezwaar.";
const DAG = 86400000;

const plusDagen = (iso, n) => new Date(new Date(iso).getTime() + n * DAG).toISOString();
const plusWeken = (iso, n) => plusDagen(iso, 7 * n);
const datum = (iso) => iso.slice(0, 10);
const leesbaar = (iso) => {
  const d = new Date(iso);
  const maanden = ["januari", "februari", "maart", "april", "mei", "juni", "juli",
    "augustus", "september", "oktober", "november", "december"];
  return `${d.getUTCDate()} ${maanden[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

// ---------- wekkers ----------
// Een wekker is een gewone resource (type nl.vng.bezwaar.wekker): zichtbaar, in de
// audit trail, en hij overleeft een herstart. Zijn id volgt uit de zaak en zijn naam.

const wekkerId = (zaak, naam) => `${zaak}/wekker/${naam}`;
const zetWekker = (zaak, naam, op) => ({
  resourceId: wekkerId(zaak, naam), type: P + "wekker",
  resourceData: { zaak, naam, op, status: "gepland" },
});
const verzetWekker = (zaak, naam, op) => ({
  resourceId: wekkerId(zaak, naam), type: P + "wekker", patch: { op, status: "gepland" },
});
const annuleer = (zaak, naam) => ({
  resourceId: wekkerId(zaak, naam), type: P + "wekker", patch: { status: "geannuleerd" },
});
const wijzig = (zaak, patch) => ({ resourceId: zaak, type: P + "bezwaar", patch });

// ---------- beslis ----------

function beslis(i) {
  const h = i.handeling;
  const soort = h.type.slice((P + "bezwaar.").length);
  const zaak = h.subject;
  const d = h.data || {};
  const b = i.stand;
  const nu = i.nu;

  if (soort === "ingediend") {
    if (b) return { weiger: "Dit bezwaar bestaat al." };
    if (!d.besluit) return { weiger: "Tegen welk besluit maakt u bezwaar? (besluit ontbreekt)" };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.datumBesluit || ""))
      return { weiger: "De datum van het besluit ontbreekt (JJJJ-MM-DD)." };
    if (d.datumBesluit > datum(nu)) return { weiger: "Het besluit kan niet in de toekomst liggen." };

    // Art. 6:7 en 6:8: zes weken, vanaf de dag na de bekendmaking.
    const bezwaartermijnEinde = plusWeken(d.datumBesluit + "T23:59:59.000Z", 6);
    const tijdig = datum(nu) <= datum(bezwaartermijnEinde);
    // Art. 7:10: de beslistermijn gaat pas lopen na de bezwaartermijn: zes weken, of
    // twaalf met een adviescommissie. Een vroeg bezwaar geeft dus geen vroege deadline.
    const start = tijdig ? bezwaartermijnEinde : nu;
    const termijnEinde = plusWeken(start, d.adviescommissie ? 12 : 6);
    // Art. 6:6: zonder gronden krijgt de indiener eerst de kans het aan te vullen.
    const volledig = !!(d.gronden && d.gronden.trim());
    const wekkers = ["beslistermijn-bijna", "beslistermijn"];
    const commits = [
      zetWekker(zaak, "beslistermijn-bijna", plusDagen(termijnEinde, -7)),
      zetWekker(zaak, "beslistermijn", termijnEinde),
    ];
    if (!volledig) {
      wekkers.push("herstel");
      commits.push(zetWekker(zaak, "herstel", plusWeken(nu, 2)));
    }
    commits.unshift({
      resourceId: zaak, type: P + "bezwaar",
      resourceData: {
        indiener: i.actor.id, besluit: d.besluit, datumBesluit: d.datumBesluit,
        gronden: d.gronden || "", ontvangen: nu, bezwaartermijnEinde, tijdig,
        adviescommissie: !!d.adviescommissie, termijnEinde, verdaagd: false,
        status: volledig ? "in-behandeling" : "onvolledig",
        horen: { status: "te-plannen" }, team: "bezwaar", wekkers,
        ...(volledig ? {} : { herstelTot: plusWeken(nu, 2) }),
      },
    });
    return { commits };
  }

  if (!b) return { weiger: "Dit bezwaar bestaat niet." };
  const open = b.status !== "besloten";

  if (soort === "gronden-aangevuld") {
    if (b.indiener !== i.actor.id) return { weiger: "Alleen de indiener kan gronden aanvullen." };
    if (b.status !== "onvolledig") return { weiger: "Er hoeft niets aangevuld te worden." };
    if (!(d.gronden || "").trim()) return { weiger: "De gronden zijn leeg." };
    return { commits: [
      wijzig(zaak, { gronden: d.gronden, status: "in-behandeling", herstelTot: null }),
      annuleer(zaak, "herstel"),
    ] };
  }

  if (soort === "hoorzitting-gepland") {
    if (!open) return { weiger: "Er is al beslist." };
    if (!d.datum) return { weiger: "Wanneer is de hoorzitting? (datum ontbreekt)" };
    if (d.datum <= nu) return { weiger: "Een hoorzitting plan je in de toekomst." };
    if (d.datum > b.termijnEinde)
      return { weiger: `De hoorzitting valt na de beslistermijn (${leesbaar(b.termijnEinde)}). Verdaag eerst.` };
    return { commits: [wijzig(zaak, { horen: { status: "gepland", datum: d.datum, locatie: d.locatie || null } })] };
  }

  if (soort === "gehoord") {
    if (b.horen.status !== "gepland") return { weiger: "Er is geen hoorzitting gepland." };
    return { commits: [wijzig(zaak, { horen: { ...b.horen, status: "gehouden", verslag: d.verslag || "" } })] };
  }

  if (soort === "afgezien-van-horen") {
    if (!open) return { weiger: "Er is al beslist." };
    // Art. 7:3 onder c: de indiener ziet af. Een medewerker legt het vast namens hem.
    return { commits: [wijzig(zaak, { horen: { status: "afgezien", door: i.actor.id } })] };
  }

  if (soort === "verdaagd") {
    if (!open) return { weiger: "Er is al beslist." };
    if (b.status === "termijn-verstreken")
      return { weiger: "De termijn is al verstreken; verdagen moet daarvoor (art. 7:10 lid 3)." };
    if (b.verdaagd)
      return { weiger: "Al een keer verdaagd. Nog langer kan alleen met instemming van de indiener (art. 7:10 lid 4)." };
    if (!d.reden) return { weiger: "Waarom wordt er verdaagd? (reden ontbreekt)" };
    const termijnEinde = plusWeken(b.termijnEinde, 6);
    return { commits: [
      wijzig(zaak, { termijnEinde, verdaagd: true, verdagingsreden: d.reden }),
      verzetWekker(zaak, "beslistermijn-bijna", plusDagen(termijnEinde, -7)),
      verzetWekker(zaak, "beslistermijn", termijnEinde),
    ] };
  }

  if (soort === "besloten") {
    if (!open) return { weiger: "Er is al beslist." };
    const uitkomsten = ["gegrond", "ongegrond", "niet-ontvankelijk"];
    if (!uitkomsten.includes(d.uitkomst)) return { weiger: `De uitkomst is een van: ${uitkomsten.join(", ")}.` };
    if (!(d.motivering || "").trim()) return { weiger: "Een beslissing op bezwaar moet gemotiveerd zijn (art. 7:12)." };
    // Art. 7:2 en 7:3: eerst horen, tenzij niet-ontvankelijk of de indiener afziet.
    if (d.uitkomst !== "niet-ontvankelijk" && !["gehouden", "afgezien"].includes(b.horen.status))
      return { weiger: "Eerst horen (art. 7:2), of vastleggen dat de indiener daarvan afziet (art. 7:3)." };
    const commits = [wijzig(zaak, {
      status: "besloten",
      beslissing: { uitkomst: d.uitkomst, motivering: d.motivering, datum: nu, binnenTermijn: nu <= b.termijnEinde },
    })];
    for (const w of b.wekkers || []) commits.push(annuleer(zaak, w));
    return { commits };
  }

  if (soort === "termijn-verstreken") {
    if (!open) return { weiger: "Er is al beslist." };
    return { commits: [wijzig(zaak, { status: "termijn-verstreken" })] };
  }

  return { weiger: `Onbekende handeling ${h.type}.` };
}

// ---------- reageer: berichten ----------

function bericht(zaak, soort, aan, onderwerp, tekst, nu) {
  const id = `${zaak}/bericht/${soort}`;
  return {
    type: P + "bericht.verstuurd", subject: id,
    data: { commits: [{ resourceId: id, type: P + "bericht",
      resourceData: { aan, zaak, soort, onderwerp, tekst, verstuurd: nu } }] },
  };
}

function reageer(i) {
  const e = i.event;
  const b = i.stand;
  if (!b) return null;
  const zaak = e.subject;
  const soort = e.type.slice((P + "bezwaar.").length);
  const groet = "\n\nMet vriendelijke groet,\nTeam Bezwaar, gemeente Demodam";
  const uniek = e.id.slice(-8);

  if (soort === "ingediend") {
    // Art. 6:14: het bestuursorgaan bevestigt de ontvangst.
    let tekst = `Beste indiener,\n\nWe hebben uw bezwaar tegen besluit ${b.besluit} ontvangen op ${leesbaar(b.ontvangen)}. ` +
      `We beslissen uiterlijk op ${leesbaar(b.termijnEinde)}.`;
    if (!b.tijdig)
      tekst += `\n\nLet op: de bezwaartermijn liep tot ${leesbaar(b.bezwaartermijnEinde)}. Laat ons weten waarom u later bent; ` +
        "als dat verschoonbaar is, behandelen we uw bezwaar gewoon (art. 6:11).";
    if (b.status === "onvolledig")
      tekst += `\n\nUw bezwaar bevat nog geen gronden: waarom bent u het niet eens met het besluit? ` +
        `Vul dat aan voor ${leesbaar(b.herstelTot)} (art. 6:6).`;
    return { handelingen: [bericht(zaak, "ontvangstbevestiging", b.indiener, "Ontvangstbevestiging van uw bezwaar", tekst + groet, i.nu)] };
  }
  if (soort === "hoorzitting-gepland") {
    const tekst = `Beste indiener,\n\nWe nodigen u uit voor een hoorzitting over uw bezwaar op ${leesbaar(b.horen.datum)}` +
      `${b.horen.locatie ? " in " + b.horen.locatie : ""}. Komt u liever niet, dan kunt u afzien van horen.`;
    return { handelingen: [bericht(zaak, "uitnodiging-" + uniek, b.indiener, "Uitnodiging hoorzitting", tekst + groet, i.nu)] };
  }
  if (soort === "verdaagd") {
    // Art. 7:10 lid 3: verdagen gebeurt schriftelijk.
    const tekst = `Beste indiener,\n\nWe hebben meer tijd nodig om te beslissen op uw bezwaar: ${b.verdagingsreden}. ` +
      `We beslissen nu uiterlijk op ${leesbaar(b.termijnEinde)}.`;
    return { handelingen: [bericht(zaak, "verdaging", b.indiener, "We hebben meer tijd nodig", tekst + groet, i.nu)] };
  }
  if (soort === "besloten") {
    const u = b.beslissing.uitkomst;
    const uitleg = u === "gegrond" ? "U krijgt gelijk: we herroepen het besluit."
      : u === "ongegrond" ? "We blijven bij het besluit."
      : "We kunnen uw bezwaar niet inhoudelijk behandelen.";
    const tekst = `Beste indiener,\n\nWe hebben beslist op uw bezwaar tegen besluit ${b.besluit}: ${u}. ${uitleg}\n\n` +
      `${b.beslissing.motivering}\n\nBent u het hier niet mee eens, dan kunt u binnen zes weken in beroep bij de rechtbank.`;
    return { handelingen: [bericht(zaak, "beslissing", b.indiener, "Beslissing op uw bezwaar", tekst + groet, i.nu)] };
  }
  return null;
}

// ---------- wekker ----------

function wekker(i) {
  const w = i.wekker;
  const b = i.stand;
  if (!b || b.status === "besloten") return null;
  const zaak = w.zaak;

  if (w.naam === "beslistermijn-bijna") {
    const tekst = `Over een week (${leesbaar(b.termijnEinde)}) verstrijkt de beslistermijn van bezwaar ${zaak}. ` +
      `Horen: ${b.horen.status}. ${b.verdaagd ? "Al verdaagd." : "Verdagen kan nog, met zes weken."}`;
    return { handelingen: [bericht(zaak, "termijn-bijna", "team:bezwaar", "Beslistermijn verstrijkt over een week", tekst, i.nu)] };
  }
  if (w.naam === "beslistermijn") {
    // Art. 4:17: na een ingebrekestelling en twee weken loopt een dwangsom.
    const tekst = `Beste indiener,\n\nWe hebben niet op tijd beslist op uw bezwaar: de termijn liep tot ${leesbaar(b.termijnEinde)}. ` +
      "Dat spijt ons. U kunt ons schriftelijk in gebreke stellen; beslissen we daarna niet binnen twee weken, " +
      "dan krijgt u een dwangsom (art. 4:17 Awb).\n\nMet vriendelijke groet,\nTeam Bezwaar, gemeente Demodam";
    return { handelingen: [
      { type: P + "bezwaar.termijn-verstreken", subject: zaak, data: {} },
      bericht(zaak, "termijn-verstreken", b.indiener, "We zijn te laat met beslissen", tekst, i.nu),
    ] };
  }
  if (w.naam === "herstel" && b.status === "onvolledig") {
    const tekst = `De indiener van bezwaar ${zaak} heeft de gronden niet aangevuld voor ${leesbaar(b.herstelTot)}. ` +
      "Het bezwaar kan nu niet-ontvankelijk worden verklaard (art. 6:6); horen is dan niet nodig (art. 7:3).";
    return { handelingen: [bericht(zaak, "herstel-verlopen", "team:bezwaar", "Gronden niet aangevuld", tekst, i.nu)] };
  }
  return null;
}
