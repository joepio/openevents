// Uitvoerbare specificatie voor het bewijs van verzending, geen verzendconsumer.
// Deze klok rekent met UTC-uren, niet met een wettelijke termijnenkalender.
const UUR = 3_600_000;

export function openVerplichting(pakket, regel, ontvangen, berichtId) {
  const deadline = Date.parse(ontvangen) + regel.urenTotUitersteVerzending * UUR;
  return {
    versie: pakket.versie, regel: regel.id, berichtId, deadline,
    waarschuwVanaf: deadline - regel.urenWaarschuwingVoorDeadline * UUR,
    bewijs: null,
  };
}

// De verzenddienst levert een bevestiging voor precies deze opdracht. Een
// registratie in het zaakdossier of een afwijzing is géén bevestiging.
export function verwerkBewijs(taak, resultaat) {
  if (taak.bewijs || resultaat.berichtId !== taak.berichtId ||
      resultaat.uitkomst !== "aanvaard" || !resultaat.bewijsId) return taak;
  return { ...taak, bewijs: { id: resultaat.bewijsId, op: resultaat.op } };
}

export function beoordeel(taak, nu) {
  if (taak.bewijs) return {
    status: "verzonden", opTijd: Date.parse(taak.bewijs.op) <= taak.deadline,
  };
  if (Date.parse(nu) > taak.deadline) return { status: "te-laat" };
  if (Date.parse(nu) >= taak.waarschuwVanaf) return { status: "waarschuwen" };
  return { status: "open" };
}
