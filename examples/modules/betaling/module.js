// Betalen als gedeelde module. Een andere module vraagt (betaling.gevraagd, met zaak,
// voor wie, bedrag); deze module maakt de betaling, een taak voor de betaler en een
// wekker op de vervaldatum. Wie vroeg, reageert op nl.vng.betalingen.betaling.voldaan
// en ziet in i.stand (de betaling) de zaak en `door`.

const P = "nl.vng.betalingen.betaling.";

function verwerk(i) {
  const h = i.handeling, d = h.data || {}, b = i.stand, nu = i.nu, id = h.subject;
  const soort = soortVan(h.type, P);

  if (soort === "gevraagd") {
    if (b && b.status === "open") return weiger("Er staat al een betaling open.");
    const vervalt = tijd.eindeDag(tijd.dagen(nu, d.termijnDagen || 14));
    // Een zaak kan meer betalingen hebben (verlengen, aanvullende leges): de taak
    // hoort bij deze betaling.
    const taakNaam = "betalen-" + id.split("/").pop();
    return klaar([
      maak(id, "nl.vng.betalingen.betaling", {
        zaak: d.zaak, voor: d.voor, door: i.actor.id, bedrag: d.bedrag,
        omschrijving: d.omschrijving, status: "open", vervalt, taak: taakNaam,
      }),
      taak.open(d.zaak, taakNaam, {
        titel: `Betaal ${euro(d.bedrag)}: ${d.omschrijving}`, voor: d.voor,
        handeling: P + "voldaan", deadline: vervalt, betaling: id,
      }, nu),
      wekkers.zet(id, "vervalt", vervalt),
    ]);
  }
  if (!b) return weiger("Deze betaling bestaat niet.");

  if (soort === "voldaan") {
    if (b.status === "betaald") return weiger("Deze betaling is al voldaan.");
    if (b.status !== "open") return weiger(`Deze betaling is ${b.status}.`);
    return klaar([
      wijzig(id, { status: "betaald", betaaldOp: nu, transactie: d.transactie || `demo-${nu}` }),
      taak.klaar(b.zaak, b.taak, nu),
      wekkers.annuleer(id, "vervalt"),
    ]);
  }
  if (soort === "geannuleerd") {
    if (b.status !== "open") return weiger(`Deze betaling is ${b.status}; annuleren kan alleen een open betaling.`);
    return klaar([wijzig(id, { status: "geannuleerd" }), taak.vervalt(b.zaak, b.taak), wekkers.annuleer(id, "vervalt")]);
  }
  if (soort === "verlopen") {
    if (b.status !== "open") return weiger("Niets te laten verlopen.");
    return klaar([wijzig(id, { status: "verlopen" }), taak.vervalt(b.zaak, b.taak)]);
  }
  if (soort === "terugbetaald") {
    if (b.status !== "betaald") return weiger("Terugbetalen kan alleen na betalen.");
    if (d.bedrag > b.bedrag - (b.terugbetaald || 0)) return weiger("Meer terugbetalen dan er betaald is, kan niet.");
    const totaal = (b.terugbetaald || 0) + d.bedrag;
    return klaar([wijzig(id, { terugbetaald: totaal, ...(totaal === b.bedrag ? { status: "terugbetaald" } : {}) })]);
  }
  return weiger(`Onbekende handeling ${h.type}.`);
}

function reageer(i) {
  const b = i.stand, e = i.event;
  if (!b) return null;
  if (e.type === P + "voldaan")
    return { handelingen: [verstuur(e.subject, "kwitantie", b.voor, "Betaling ontvangen",
      `We hebben ${euro(b.bedrag)} ontvangen voor: ${b.omschrijving}. Kenmerk ${b.transactie}.`, i.nu)] };
  if (e.type === P + "terugbetaald")
    return { handelingen: [verstuur(e.subject, "terugbetaling-" + e.id.slice(-6), b.voor, "Terugbetaling",
      `We betalen u ${euro(b.terugbetaald)} terug voor: ${b.omschrijving}.`, i.nu)] };
  return null;
}

function wekker(i) {
  const w = i.wekker, b = i.stand;
  if (w.naam !== "vervalt" || !b || b.status !== "open") return null;
  return { handelingen: [
    { type: P + "verlopen", subject: w.zaak, data: {} },
    verstuur(w.zaak, "verlopen", b.voor, "Betaling niet ontvangen",
      `We hebben de betaling van ${euro(b.bedrag)} voor ${b.omschrijving} niet op tijd ontvangen. De aanvraag kan daardoor niet verder.`, i.nu),
  ] };
}

function mogelijk(i) {
  const b = i.stand;
  if (!b) return [P + "gevraagd"];
  if (b.status === "open") return [P + "voldaan", P + "geannuleerd"];
  if (b.status === "betaald") return [P + "terugbetaald"];
  return [];
}
