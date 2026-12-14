// Geen handelingen: dit pakket brengt het profiel mee (personen, adressen, voertuigen) en
// één vraag, "adres": postcode en huisnummer opzoeken in de BAG, zoals een formulier dat
// doet met de PDOK Locatieserver of de BAG API. Alleen openbare adresgegevens.

const klein = (s) => String(s || "").trim().toLowerCase();

function vraag(i) {
  if (i.vraag !== "adres") return { fout: "Onbekende vraag." };
  const d = i.data || {};
  const postcode = String(d.postcode || "").replace(/\s+/g, "").toUpperCase();
  if (!/^[1-9][0-9]{3}[A-Z]{2}$/.test(postcode)) return { fout: "Geef een postcode als 1234 AB." };
  const nr = parseInt(d.huisnummer, 10);
  if (!(nr > 0)) return { fout: "Geef een huisnummer." };
  const alle = query("nl.vng.basisregistraties.adres", { op: "and", args: [
    { op: "=", args: [{ property: "postcode" }, postcode] },
    { op: "=", args: [{ property: "huisnummer" }, String(nr)] },
  ] }).map(bag.alsAdres);
  // Huisletter en toevoeging verfijnen. Zonder letter of toevoeging blijven alle varianten
  // over, om uit te kiezen.
  const past = alle.filter((a) =>
    (!d.huisletter || klein(a.huisletter) === klein(d.huisletter)) &&
    (!d.huisnummertoevoeging || klein(a.huisnummertoevoeging) === klein(d.huisnummertoevoeging)));
  past.sort((a, b) => `${a.huisletter || ""}${a.huisnummertoevoeging || ""}`.localeCompare(`${b.huisletter || ""}${b.huisnummertoevoeging || ""}`));
  return { adressen: past, opPostcodeEnNummer: alle.length };
}
