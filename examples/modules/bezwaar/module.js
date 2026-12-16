// Bezwaar volgens de Algemene wet bestuursrecht, als module van OpenEvents.
//
// Het profiel nl.vng.bezwaar zegt wat er is en wie wat mag. Deze module zegt wat er
// gebeurt: termijnen uitrekenen, horen afdwingen, verdagen begrenzen, berichten sturen
// en wekkers zetten. Dat is logica die in een zaaktype of BPMN-schema niet past.
//
// Drie haken, elk JSON erin, JSON eruit (docs/modules.md):
//   verwerk(i)  een handeling komt binnen: geef de commits, of { weiger: "reden" }
//   reageer(i)  er is iets gebeurd: geef nieuwe handelingen (berichten)
//   wekker(i)   een moment dat de module vroeg, is daar
//
// De klok is die van de host (i.nu, en Date.now() geeft hetzelfde): zelfde invoer,
// zelfde uitkomst.

const P = "nl.vng.bezwaar.";
const DAG = 86400000;

const plusDagen = tijd.dagen;
const plusWeken = tijd.weken;
const datum = tijd.datum;
const leesbaar = tijd.leesbaar;

// Wekkers, berichten en taken komen uit de standaardbibliotheek (prelude.js): het
// basisprofiel openevents.basis heeft de types, de host laat wekkers afgaan.
const zetWekker = wekkers.zet;
const verzetWekker = wekkers.verzet;
const annuleer = wekkers.annuleer;
const zaakWijzig = (zaak, patch) => wijzig(zaak, patch);

// De taak van het team wijst naar de handeling die nu aan de beurt is: eerst horen
// (art. 7:2), dan beslissen. Zonder gronden wijst hij nergens naar: dan is de indiener
// aan zet. Dit stuurt alleen de werkplek; wat mag, bepalen `verwerk` en `mogelijk`.
const aanDeBeurt = (horen) => P + "bezwaar." +
  ({ "te-plannen": "hoorzitting-gepland", gepland: "gehoord" }[horen.status] || "besloten");
const taakVerder = (zaak, horen) => wijzig(taak.id(zaak, "behandelen"), { handeling: aanDeBeurt(horen) });

// ---------- besluiten ----------
// Een zaak kan meerdere besluiten hebben: de beslissing op bezwaar, een nieuw besluit
// na herroeping, een dwangsombeschikking, een tweede beslissing na vernietiging. Elk is
// een eigen resource, genummerd binnen de zaak; `vervangt` wijst naar wat het vervangt.

const besluitId = (zaak, n) => `${zaak}/besluit/${n}`;
const nieuwBesluit = (zaak, n, b, velden) => ({
  resourceId: besluitId(zaak, n), type: P + "besluit",
  resourceData: { zaak, voor: b.indiener, nummer: n, status: "geldig", ...velden },
});

// Art. 4:17 lid 2: 23 euro per dag de eerste 14 dagen, 35 de volgende 14, daarna 45;
// hoogstens 42 dagen. De dwangsom loopt vanaf twee weken na de ingebrekestelling.
function dwangsom(ingebreke, tot) {
  const start = new Date(plusDagen(ingebreke, 14)).getTime();
  const dagen = Math.max(0, Math.min(42, Math.ceil((new Date(tot).getTime() - start) / DAG)));
  let bedrag = 0;
  for (let d = 1; d <= dagen; d++) bedrag += d <= 14 ? 23 : d <= 28 ? 35 : 45;
  return { dagen, bedrag };
}

// ---------- verwerk ----------

function verwerk(i) {
  const h = i.handeling;
  const soort = h.type.slice((P + "bezwaar.").length);
  const zaak = h.subject;
  const d = h.data || {};
  const b = i.stand;
  const nu = i.nu;

  if (soort === "ingediend") {
    if (b) return { weiger: "Dit bezwaar bestaat al." };
    if (!d.besluit) return { weiger: "Tegen welk besluit maakt u bezwaar? (besluit ontbreekt)" };
    // Een besluit dat in OpenEvents staat (bijvoorbeeld van de module
    // omgevingsvergunning): de datum en het rechtsmiddel komen daarvandaan.
    const bron = stand(d.besluit);
    if (bron && bron.datum) {
      if (bron.rechtsmiddel === "beroep")
        return { weiger: "Tegen dit besluit staat geen bezwaar open maar beroep bij de rechtbank (na een uitgebreide procedure, Awb 7:1)." };
      d.datumBesluit = datum(bron.datum);
    }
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
      commits.push(taak.open(zaak, "gronden", {
        titel: "Vul de gronden van uw bezwaar aan", voor: i.actor.id,
        handeling: P + "bezwaar.gronden-aangevuld", deadline: plusWeken(nu, 2),
      }, nu));
    }
    // De werkvoorraad van het team: een taak die naar de beslissing wijst.
    commits.push(taak.open(zaak, "behandelen", {
      titel: "Bezwaar behandelen en beslissen", team: "bezwaar",
      ...(volledig ? { handeling: aanDeBeurt({ status: "te-plannen" }) } : { toelichting: "Wacht op de gronden van de indiener" }), deadline: termijnEinde,
    }, nu));
    commits.unshift({
      resourceId: zaak, type: P + "bezwaar",
      resourceData: {
        indiener: i.actor.id, besluit: d.besluit, datumBesluit: d.datumBesluit,
        ...(bron && bron.voor ? { derde: bron.voor !== i.actor.id, zaakBesluit: bron.zaak || null } : {}),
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
  const open = ["onvolledig", "in-behandeling", "termijn-verstreken"].includes(b.status);

  if (soort === "gronden-aangevuld") {
    if (b.indiener !== i.actor.id) return { weiger: "Alleen de indiener kan gronden aanvullen." };
    if (b.status !== "onvolledig") return { weiger: "Er hoeft niets aangevuld te worden." };
    if (!(d.gronden || "").trim()) return { weiger: "De gronden zijn leeg." };
    return { commits: [
      zaakWijzig(zaak, { gronden: d.gronden, status: "in-behandeling", herstelTot: null }),
      annuleer(zaak, "herstel"),
      taak.klaar(zaak, "gronden", nu),
      wijzig(taak.id(zaak, "behandelen"), { handeling: aanDeBeurt(b.horen), toelichting: null }),
    ] };
  }

  if (soort === "hoorzitting-gepland") {
    if (!open) return { weiger: "Er is al beslist." };
    if (!d.datum) return { weiger: "Wanneer is de hoorzitting? (datum ontbreekt)" };
    if (d.datum <= nu) return { weiger: "Een hoorzitting plan je in de toekomst." };
    if (d.datum > b.termijnEinde)
      return { weiger: `De hoorzitting valt na de beslistermijn (${leesbaar(b.termijnEinde)}). Verdaag eerst.` };
    const horen = { status: "gepland", datum: d.datum, locatie: d.locatie || null };
    return { commits: [zaakWijzig(zaak, { horen }), ...(b.status === "onvolledig" ? [] : [taakVerder(zaak, horen)])] };
  }

  if (soort === "gehoord") {
    if (b.horen.status !== "gepland") return { weiger: "Er is geen hoorzitting gepland." };
    const horen = { ...b.horen, status: "gehouden", verslag: d.verslag || "" };
    return { commits: [zaakWijzig(zaak, { horen }), ...(open && b.status !== "onvolledig" ? [taakVerder(zaak, horen)] : [])] };
  }

  if (soort === "afgezien-van-horen") {
    if (!open) return { weiger: "Er is al beslist." };
    // Art. 7:3 onder c: de indiener ziet af. Een medewerker legt het vast namens hem.
    const horen = { status: "afgezien", door: i.actor.id };
    return { commits: [zaakWijzig(zaak, { horen }), ...(b.status === "onvolledig" ? [] : [taakVerder(zaak, horen)])] };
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
      zaakWijzig(zaak, { termijnEinde, verdaagd: true, verdagingsreden: d.reden }),
      verzetWekker(zaak, "beslistermijn-bijna", plusDagen(termijnEinde, -7)),
      verzetWekker(zaak, "beslistermijn", termijnEinde),
      wijzig(taak.id(zaak, "behandelen"), { deadline: termijnEinde }),
    ] };
  }

  if (soort === "besloten") {
    // De beslissing op bezwaar. Na een vernietiging door de rechter kan er een tweede
    // komen; die vervangt de vernietigde. Elk besluit is een eigen resource.
    if (!open) return { weiger: "Er is al beslist; een nieuwe beslissing kan pas na vernietiging door de rechter." };
    if (b.status === "onvolledig" && d.uitkomst !== "niet-ontvankelijk")
      return { weiger: "Zonder gronden kan het bezwaar alleen niet-ontvankelijk worden verklaard (art. 6:6)." };
    const uitkomsten = ["gegrond", "deels-gegrond", "ongegrond", "niet-ontvankelijk"];
    if (!uitkomsten.includes(d.uitkomst)) return { weiger: `De uitkomst is een van: ${uitkomsten.join(", ")}.` };
    if (!(d.motivering || "").trim()) return { weiger: "Een beslissing op bezwaar moet gemotiveerd zijn (art. 7:12)." };
    // Art. 7:2 en 7:3: eerst horen, tenzij niet-ontvankelijk of de indiener afziet.
    if (d.uitkomst !== "niet-ontvankelijk" && !["gehouden", "afgezien"].includes(b.horen.status))
      return { weiger: "Eerst horen (art. 7:2), of vastleggen dat de indiener daarvan afziet (art. 7:3)." };
    // Deels gegrond: zeg per grond wat het oordeel is.
    const oordelen = d.oordelen || [];
    if (d.uitkomst === "deels-gegrond") {
      const ok = oordelen.length > 0 && oordelen.every((o) => o.grond && ["gegrond", "ongegrond"].includes(o.oordeel));
      if (!ok || !oordelen.some((o) => o.oordeel === "gegrond") || !oordelen.some((o) => o.oordeel === "ongegrond"))
        return { weiger: "Bij deels gegrond: geef per grond een oordeel (oordelen: [{ grond, oordeel: gegrond | ongegrond }]), minstens een van elk." };
    }
    const n = (b.aantalBesluiten || 0) + 1;
    const bob = besluitId(zaak, n);
    const commits = [nieuwBesluit(zaak, n, b, {
      soort: "beslissing-op-bezwaar", uitkomst: d.uitkomst, motivering: d.motivering,
      ...(oordelen.length ? { oordelen } : {}),
      datum: nu, binnenTermijn: nu <= b.termijnEinde,
      ...(b.vernietigd ? { vervangt: b.vernietigd } : {}),
    })];
    let status = "besloten";
    let aantal = n;
    // Art. 7:11 lid 2: is het bezwaar (deels) gegrond, dan herroept het bestuursorgaan
    // het besluit en neemt het zo nodig een nieuw besluit. Dat kan meteen, of later.
    if (d.uitkomst === "gegrond" || d.uitkomst === "deels-gegrond") {
      if (d.nieuwBesluit) {
        aantal = n + 1;
        commits.push(nieuwBesluit(zaak, aantal, b, {
          soort: "nieuw-besluit", inhoud: d.nieuwBesluit, motivering: d.motivering,
          vervangt: b.besluit, opGrondVan: bob, datum: nu,
        }));
      } else if (!d.geenNieuwBesluitNodig) {
        status = "nieuw-besluit-nodig";
        commits.push(taak.open(zaak, "nieuw-besluit", {
          titel: "Nieuw besluit nemen", team: "bezwaar", handeling: P + "bezwaar.nieuw-besluit-genomen",
        }, nu));
      }
    }
    commits.push(zaakWijzig(zaak, {
      status, aantalBesluiten: aantal, beslissingOpBezwaar: bob, beslistOp: nu, vernietigd: null, wekkers: [],
    }));
    for (const w of b.wekkers || []) commits.push(annuleer(zaak, w));
    commits.push(taak.klaar(zaak, "behandelen", nu));
    if (b.status === "onvolledig") commits.push(taak.vervalt(zaak, "gronden"));
    return { commits };
  }

  if (soort === "nieuw-besluit-genomen") {
    if (b.status !== "nieuw-besluit-nodig")
      return { weiger: "Er hoeft geen nieuw besluit genomen te worden (alleen na een gegrond bezwaar, art. 7:11)." };
    if (!(d.inhoud || "").trim()) return { weiger: "Wat is het nieuwe besluit? (inhoud ontbreekt)" };
    if (!(d.motivering || "").trim()) return { weiger: "Ook het nieuwe besluit moet gemotiveerd zijn (art. 3:46)." };
    const n = b.aantalBesluiten + 1;
    return { commits: [
      nieuwBesluit(zaak, n, b, {
        soort: "nieuw-besluit", inhoud: d.inhoud, motivering: d.motivering,
        vervangt: b.besluit, opGrondVan: b.beslissingOpBezwaar, datum: nu,
      }),
      zaakWijzig(zaak, { status: "besloten", aantalBesluiten: n }),
      taak.klaar(zaak, "nieuw-besluit", nu),
    ] };
  }

  if (soort === "in-gebreke-gesteld") {
    // Art. 4:17: na een ingebrekestelling heeft het bestuursorgaan twee weken; daarna
    // loopt een dwangsom, hoogstens 42 dagen.
    if (b.indiener !== i.actor.id && !["medewerker", "kcc"].includes((i.actor.claims || {}).rol))
      return { weiger: "Alleen de indiener (of een medewerker namens hem) stelt in gebreke." };
    if (b.status !== "termijn-verstreken") return { weiger: "In gebreke stellen kan pas als de beslistermijn verstreken is." };
    if (b.ingebrekestelling) return { weiger: "Er is al een ingebrekestelling." };
    const ontvangen = d.ontvangen || nu;
    const max = plusDagen(ontvangen, 14 + 42);
    return { commits: [
      zaakWijzig(zaak, { ingebrekestelling: ontvangen, wekkers: [...(b.wekkers || []), "dwangsom-max"] }),
      zetWekker(zaak, "dwangsom-max", max),
    ] };
  }

  if (soort === "dwangsom-vastgesteld") {
    // Art. 4:18: het bestuursorgaan stelt de dwangsom vast bij beschikking: weer een
    // besluit in dezelfde zaak. De module rekent; niemand typt een bedrag in.
    if (!b.ingebrekestelling) return { weiger: "Zonder ingebrekestelling is er geen dwangsom (art. 4:17)." };
    if (b.dwangsom) return { weiger: "De dwangsom is al vastgesteld." };
    const { dagen, bedrag } = dwangsom(b.ingebrekestelling, b.beslistOp || nu);
    const n = (b.aantalBesluiten || 0) + 1;
    return { commits: [
      nieuwBesluit(zaak, n, b, {
        soort: "dwangsom", dagen, bedrag, datum: nu,
        motivering: dagen
          ? `Ingebrekestelling ontvangen op ${leesbaar(b.ingebrekestelling)}; ${dagen} dagen te laat na de twee weken van art. 4:17 lid 1.`
          : "Binnen twee weken na de ingebrekestelling beslist: geen dwangsom verschuldigd.",
      }),
      zaakWijzig(zaak, { dwangsom: besluitId(zaak, n), aantalBesluiten: n }),
    ] };
  }

  if (soort === "vernietigd") {
    // De rechter vernietigt de beslissing op bezwaar (art. 8:72): het bezwaar ligt weer
    // open en er moet opnieuw beslist worden, binnen de termijn die de rechter geeft.
    if (!b.beslissingOpBezwaar) return { weiger: "Er is nog geen beslissing op bezwaar om te vernietigen." };
    if (!(d.uitspraak || "").trim()) return { weiger: "Welke uitspraak? (uitspraak ontbreekt)" };
    const termijnEinde = d.termijn ? d.termijn + "T23:59:59.000Z" : plusWeken(nu, 6);
    if (termijnEinde <= nu) return { weiger: "De nieuwe termijn ligt in het verleden." };
    return { commits: [
      { resourceId: b.beslissingOpBezwaar, type: P + "besluit", patch: { status: "vernietigd", vernietigdBij: d.uitspraak } },
      zaakWijzig(zaak, {
        status: "in-behandeling", vernietigd: b.beslissingOpBezwaar, beslissingOpBezwaar: null,
        beslistOp: null, termijnEinde, wekkers: ["beslistermijn-bijna", "beslistermijn"],
      }),
      verzetWekker(zaak, "beslistermijn-bijna", plusDagen(termijnEinde, -7)),
      verzetWekker(zaak, "beslistermijn", termijnEinde),
      wijzig(taak.id(zaak, "behandelen"), { status: "open", deadline: termijnEinde, afgerond: null, handeling: aanDeBeurt(b.horen) }),
    ] };
  }

  if (soort === "termijn-verstreken") {
    if (!open) return { weiger: "Er is al beslist." };
    return { commits: [zaakWijzig(zaak, { status: "termijn-verstreken", teLaat: true })] };
  }

  return { weiger: `Onbekende handeling ${h.type}.` };
}

// ---------- reageer: berichten ----------

const besluitenIn = (e) => ((e.data || {}).commits || [])
  .filter((c) => c.type === P + "besluit" && c.resourceData).map((c) => c.resourceData);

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
    return { handelingen: [verstuur(zaak, "ontvangstbevestiging", b.indiener, "Ontvangstbevestiging van uw bezwaar", tekst + groet, i.nu)] };
  }
  if (soort === "hoorzitting-gepland") {
    const tekst = `Beste indiener,\n\nWe nodigen u uit voor een hoorzitting over uw bezwaar op ${leesbaar(b.horen.datum)}` +
      `${b.horen.locatie ? " in " + b.horen.locatie : ""}. Komt u liever niet, dan kunt u afzien van horen.`;
    return { handelingen: [verstuur(zaak, "uitnodiging-" + uniek, b.indiener, "Uitnodiging hoorzitting", tekst + groet, i.nu)] };
  }
  if (soort === "verdaagd") {
    // Art. 7:10 lid 3: verdagen gebeurt schriftelijk.
    const tekst = `Beste indiener,\n\nWe hebben meer tijd nodig om te beslissen op uw bezwaar: ${b.verdagingsreden}. ` +
      `We beslissen nu uiterlijk op ${leesbaar(b.termijnEinde)}.`;
    return { handelingen: [verstuur(zaak, "verdaging", b.indiener, "We hebben meer tijd nodig", tekst + groet, i.nu)] };
  }
  if (soort === "besloten") {
    // De stand is na de handeling: de beslissing op bezwaar is het besluit waar
    // beslissingOpBezwaar naar wijst. De tekst volgt uit de commits van deze handeling.
    const besluiten = besluitenIn(e);
    const bob = besluiten.find((x) => x.soort === "beslissing-op-bezwaar");
    if (!bob) return null;
    const nieuw = besluiten.find((x) => x.soort === "nieuw-besluit");
    const u = bob.uitkomst;
    const uitleg = {
      "gegrond": "U krijgt gelijk: we herroepen het besluit.",
      "deels-gegrond": "U krijgt deels gelijk: " + (bob.oordelen || []).map((o) => `${o.grond}: ${o.oordeel}`).join("; ") + ".",
      "ongegrond": "We blijven bij het besluit.",
      "niet-ontvankelijk": "We kunnen uw bezwaar niet inhoudelijk behandelen.",
    }[u];
    let tekst = `Beste indiener,\n\nWe hebben ${bob.vervangt ? "opnieuw " : ""}beslist op uw bezwaar tegen besluit ${b.besluit}: ${u}. ${uitleg}\n\n` +
      `${bob.motivering}`;
    if (nieuw) tekst += `\n\nIn plaats van het oude besluit nemen we dit nieuwe besluit: ${nieuw.inhoud}`;
    else if (b.status === "nieuw-besluit-nodig") tekst += "\n\nWe nemen nog een nieuw besluit in plaats van het oude; daarover krijgt u apart bericht.";
    tekst += "\n\nBent u het hier niet mee eens, dan kunt u binnen zes weken in beroep bij de rechtbank.";
    const handelingen = [verstuur(zaak, `beslissing-${bob.nummer}`, b.indiener, "Beslissing op uw bezwaar", tekst + groet, i.nu)];
    // Art. 4:18: was het bestuursorgaan in gebreke gesteld, dan volgt de dwangsom.
    if (b.ingebrekestelling && !b.dwangsom)
      handelingen.push({ type: P + "bezwaar.dwangsom-vastgesteld", subject: zaak, data: {} });
    return { handelingen };
  }
  if (soort === "nieuw-besluit-genomen") {
    const nieuw = besluitenIn(e).find((x) => x.soort === "nieuw-besluit");
    const tekst = `Beste indiener,\n\nNa uw gegronde bezwaar nemen we een nieuw besluit in plaats van besluit ${b.besluit}:\n\n` +
      `${nieuw.inhoud}\n\n${nieuw.motivering}`;
    return { handelingen: [verstuur(zaak, `nieuw-besluit-${nieuw.nummer}`, b.indiener, "Nieuw besluit", tekst + groet, i.nu)] };
  }
  if (soort === "dwangsom-vastgesteld") {
    const ds = besluitenIn(e).find((x) => x.soort === "dwangsom");
    const tekst = `Beste indiener,\n\nOmdat we te laat beslisten op uw bezwaar, hebben we de dwangsom vastgesteld (art. 4:18 Awb): ` +
      `${ds.dagen} dagen, samen ${ds.bedrag} euro. ${ds.motivering}`;
    return { handelingen: [verstuur(zaak, "dwangsom", b.indiener, "Dwangsom bij niet tijdig beslissen", tekst + groet, i.nu)] };
  }
  if (soort === "vernietigd") {
    const tekst = `Beste indiener,\n\nDe rechter heeft onze beslissing op uw bezwaar vernietigd. We beslissen opnieuw, ` +
      `uiterlijk op ${leesbaar(b.termijnEinde)}.`;
    return { handelingen: [verstuur(zaak, `opnieuw-beslissen-${uniek}`, b.indiener, "We beslissen opnieuw op uw bezwaar", tekst + groet, i.nu)] };
  }
  return null;
}

// ---------- wekker ----------

function wekker(i) {
  const w = i.wekker;
  const b = i.stand;
  if (!b) return null;
  const zaak = w.zaak;

  if (w.naam === "dwangsom-max") {
    // Na 14 + 42 dagen loopt de dwangsom niet verder op (art. 4:17 lid 2): vaststellen,
    // ook als er nog steeds geen beslissing is.
    if (b.dwangsom) return null;
    return { handelingen: [{ type: P + "bezwaar.dwangsom-vastgesteld", subject: zaak, data: {} }] };
  }
  if (!["in-behandeling", "onvolledig", "termijn-verstreken"].includes(b.status)) return null;

  if (w.naam === "beslistermijn-bijna") {
    const tekst = `Over een week (${leesbaar(b.termijnEinde)}) verstrijkt de beslistermijn van bezwaar ${zaak}. ` +
      `Horen: ${b.horen.status}. ${b.verdaagd ? "Al verdaagd." : "Verdagen kan nog, met zes weken."}`;
    return { handelingen: [verstuur(zaak, "termijn-bijna", "team:bezwaar", "Beslistermijn verstrijkt over een week", tekst, i.nu)] };
  }
  if (w.naam === "beslistermijn") {
    // Art. 4:17: na een ingebrekestelling en twee weken loopt een dwangsom.
    const tekst = `Beste indiener,\n\nWe hebben niet op tijd beslist op uw bezwaar: de termijn liep tot ${leesbaar(b.termijnEinde)}. ` +
      "Dat spijt ons. U kunt ons schriftelijk in gebreke stellen; beslissen we daarna niet binnen twee weken, " +
      "dan krijgt u een dwangsom (art. 4:17 Awb).\n\nMet vriendelijke groet,\nTeam Bezwaar, gemeente Demodam";
    return { handelingen: [
      { type: P + "bezwaar.termijn-verstreken", subject: zaak, data: {} },
      verstuur(zaak, "termijn-verstreken", b.indiener, "We zijn te laat met beslissen", tekst, i.nu),
    ] };
  }
  if (w.naam === "herstel" && b.status === "onvolledig") {
    const tekst = `De indiener van bezwaar ${zaak} heeft de gronden niet aangevuld voor ${leesbaar(b.herstelTot)}. ` +
      "Het bezwaar kan nu niet-ontvankelijk worden verklaard (art. 6:6); horen is dan niet nodig (art. 7:3).";
    return { handelingen: [verstuur(zaak, "herstel-verlopen", "team:bezwaar", "Gronden niet aangevuld", tekst, i.nu)] };
  }
  return null;
}

// ---------- mogelijk ----------
// Welke handelingen passen nu bij de stand? Het profiel zegt wie; dit zegt wanneer.
// Een portaal of werkvoorraad laat alleen deze knoppen zien (GET /handelingen).

function mogelijk(i) {
  const b = i.stand;
  const h = (s) => P + "bezwaar." + s;
  if (!b) return [h("ingediend")];
  const uit = [];
  const open = ["onvolledig", "in-behandeling", "termijn-verstreken"].includes(b.status);
  if (b.status === "onvolledig") uit.push(h("gronden-aangevuld"));
  if (open) {
    uit.push(h("besloten"), h("afgezien-van-horen"));
    if (b.horen.status === "gepland") uit.push(h("gehoord"));
    else if (b.horen.status === "te-plannen") uit.push(h("hoorzitting-gepland"));
    if (!b.verdaagd && b.status !== "termijn-verstreken") uit.push(h("verdaagd"));
  }
  if (b.status === "termijn-verstreken" && !b.ingebrekestelling) uit.push(h("in-gebreke-gesteld"));
  if (b.status === "nieuw-besluit-nodig") uit.push(h("nieuw-besluit-genomen"));
  if (b.beslissingOpBezwaar) uit.push(h("vernietigd"));
  return uit;
}
