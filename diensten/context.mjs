// Context voor een LLM die iemand helpt in één werkstap van een dienst: een inwoner,
// een KCC-medewerker, een behandelaar. De context bevat alleen wat de doelbinding van
// die werkstap toestaat: dezelfde regel als voor een mens in die rol. Een LLM die het
// KCC helpt, krijgt dus geen gegevens die het KCC niet mag zien.
//
//   node diensten/context.mjs <dienst> <werkstap> [zaak.json]
//
// zaak.json: { "<type>": { ...stand } } met de stand van de resources van één zaak.
// Velden buiten de doelbinding worden eruit gelaten voordat de LLM ze ziet.

import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const hier = dirname(fileURLToPath(import.meta.url));
const lees = (p) => JSON.parse(readFileSync(p, "utf8"));
const [dienst, werkstap, zaakPad] = process.argv.slice(2);
if (!dienst || !werkstap) {
  console.error("gebruik: node diensten/context.mjs <dienst> <werkstap> [zaak.json]");
  process.exit(2);
}
const b = lees(join(hier, dienst, "blueprint.json"));
const db = lees(join(hier, dienst, "doelbindingen.json"));
const jur = lees(join(hier, dienst, "juridisch.json"));
const profiel = lees(join(hier, "..", "examples/modules", b.module, "profiel.json"));

const binding = db.bindings.find((x) => x.workflow === werkstap);
if (!binding) {
  console.error(`Geen doelbinding voor werkstap ${werkstap}. Zonder doel geen context.`);
  process.exit(1);
}
const doel = db.purposes.find((p) => p.id === binding.purpose && p.version === binding.version);
const groep = jur.doelgroepen?.[werkstap] || "behandelaar";
const bronnen = new Map(jur.bronnen.map((x) => [x.id, x]));

// Alleen de velden die de doelbinding toestaat.
function filter(type, stand) {
  const acc = doel.access[type];
  if (!acc) return null;
  if (acc.fields === "*") return stand;
  return Object.fromEntries(Object.entries(stand).filter(([k]) => acc.fields.includes(k)));
}

const r = [];
r.push(`# Context: ${b.titel}, werkstap ${werkstap}`, "");
r.push("## Je rol", "",
  `Je helpt een ${groep} in de werkstap \`${werkstap}\` van de dienst "${b.titel}".`,
  `Doel: ${doel.title}. ${doel.description}`, "",
  "Regels voor jou:",
  "- Gebruik alleen de gegevens en regels hieronder. Staat iets er niet in, zeg dat dan en verwijs naar de gemeente.",
  "- Noem bij een regel de bron. Is een regel gemarkeerd als demo of te verifiëren, zeg dat erbij.",
  "- Je neemt geen besluiten. Je legt uit, vat samen en stelt een volgende stap voor; een mens doet de handeling.",
  ...(groep === "inwoner" ? ["- Schrijf in eenvoudige taal (B1). Vraag nooit om medische details."] : []),
  "");

r.push("## De dienst", "", "| Fase | Stap | Wat er gebeurt |", "|---|---|---|");
for (const s of b.stappen) {
  const wat = [s.klant, s.frontstage, s.backstage].filter(Boolean).join(". ");
  r.push(`| ${s.fase} | ${s.werkstap === werkstap ? "**" + s.id + "** (jouw werkstap)" : s.id} | ${wat} |`);
}

r.push("", "## Regels en uitleg", "");
const relevant = jur.regels.filter((x) => x.uitleg?.[groep]);
for (const x of relevant) {
  const bs = x.bronnen.map((id) => bronnen.get(id)).filter(Boolean)
    .map((bron) => (bron.url ? `[${bron.titel}](${bron.url})` : bron.titel) + (bron.gecontroleerd === "te verifiëren" ? " (te verifiëren)" : ""));
  r.push(`- **${x.id}**: ${x.uitleg[groep]}${x.status ? ` _(${x.status})_` : ""}${bs.length ? `\n  Bron: ${bs.join("; ")}` : x.soort === "demo" ? "\n  Bron: demowaarde" : ""}`);
}

const mijn = b.stappen.filter((s) => s.werkstap === werkstap).flatMap((s) => s.handelingen || []);
const acties = [...new Set(mijn)].filter((h) => profiel.actions[h]);
if (acties.length) {
  r.push("", "## Handelingen in deze werkstap", "");
  for (const h of acties) r.push(`- ${profiel.actions[h].title} (\`${h}\`), alleen als: \`${profiel.actions[h].rule}\``);
}

r.push("", "## Wat je mag zien", "");
for (const [type, acc] of Object.entries(doel.access))
  r.push(`- ${profiel.types[type]?.title || type}: ${acc.fields === "*" ? "alle velden" : acc.fields.join(", ")}`);

if (zaakPad) {
  const zaak = lees(zaakPad);
  r.push("", "## De zaak", "");
  for (const [type, stand] of Object.entries(zaak)) {
    const zicht = filter(type, stand);
    if (zicht) r.push(`**${profiel.types[type]?.title || type}**`, "", "```json", JSON.stringify(zicht, null, 2), "```", "");
  }
}
console.log(r.join("\n"));
