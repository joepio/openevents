// Uitbetalen als gedeelde module, de tegenhanger van betaling. Een andere module vraagt
// (uitbetaling.gevraagd met zaak, aan, bedrag, rekening); deze module maakt de
// betaalopdracht en een taak voor team financiën. Wie vroeg, reageert op
// nl.vng.uitbetalingen.uitbetaling.uitgevoerd en ziet in i.stand de zaak en `door`.

const P = "nl.vng.uitbetalingen.uitbetaling.";

function verwerk(i) {
  const h = i.handeling, d = h.data || {}, u = i.stand, nu = i.nu, id = h.subject;
  const soort = soortVan(h.type, P);
  if (soort === "gevraagd") {
    if (u) return weiger("Deze uitbetaling bestaat al.");
    const taakNaam = "uitbetalen-" + id.split("/").pop();
    return klaar([
      maak(id, "nl.vng.uitbetalingen.uitbetaling", {
        zaak: d.zaak, aan: d.aan, ...(d.kvk ? { kvk: d.kvk } : {}), door: i.actor.id, bedrag: d.bedrag,
        omschrijving: d.omschrijving, rekening: d.rekening, status: "opdracht", taak: taakNaam,
      }),
      taak.open(d.zaak, taakNaam, {
        titel: `Uitbetalen ${euro(d.bedrag)}: ${d.omschrijving}`, team: "financien",
        handeling: P + "uitgevoerd", uitbetaling: id, deadline: tijd.eindeDag(tijd.werkdagen(nu, d.binnenDagen || 10)),
      }, nu),
    ]);
  }
  if (!u) return weiger("Deze uitbetaling bestaat niet.");
  if (soort === "uitgevoerd") {
    if (u.status !== "opdracht") return weiger(`Deze uitbetaling is ${u.status}.`);
    return klaar([wijzig(id, { status: "uitgevoerd", uitgevoerdOp: nu, kenmerk: d.kenmerk }), taak.klaar(u.zaak, u.taak, nu)]);
  }
  if (soort === "geannuleerd") {
    if (u.status !== "opdracht") return weiger(`Deze uitbetaling is ${u.status}.`);
    return klaar([wijzig(id, { status: "geannuleerd" }), taak.vervalt(u.zaak, u.taak)]);
  }
  return weiger(`Onbekende handeling ${h.type}.`);
}

function reageer(i) {
  const u = i.stand;
  if (!u || i.event.type !== P + "uitgevoerd") return null;
  return { handelingen: [verstuur(i.event.subject, "uitbetaald", u.aan, "We hebben een bedrag overgemaakt",
    `We hebben ${euro(u.bedrag)} overgemaakt voor: ${u.omschrijving}. Kenmerk ${u.kenmerk}.`, i.nu)] };
}

function mogelijk(i) {
  const u = i.stand;
  if (!u) return [];
  return u.status === "opdracht" ? [P + "uitgevoerd"] : [];
}
