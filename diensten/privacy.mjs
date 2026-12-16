// Privacyoverzicht per dienst, gegenereerd uit profiel, doelbindingen en blueprint.
// Beantwoordt de vragen die een privacytoets stelt: welke gegevens, welke categorie,
// wie schrijft, wie ziet wat in welke werkstap en waarom, hoe lang, wat is nog open.
//
//   node diensten/privacy.mjs            schrijft diensten/<dienst>/PRIVACY.md voor elke dienst
//   node diensten/privacy.mjs gpk        alleen gpk

import { readFileSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const hier = dirname(fileURLToPath(import.meta.url));
const root = join(hier, "..");
const lees = (p) => JSON.parse(readFileSync(p, "utf8"));
const cats = new Map(lees(join(hier, "gegevenscategorieen.json")).categorieen.map((c) => [c.id, c]));
const kort = (t) => t.split(".").pop();
const duur = (iso) => iso.replace(/^P/, "").replace(/(\d+)Y/, "$1 jaar ").replace(/(\d+)M/, "$1 maanden ").replace(/(\d+)D/, "$1 dagen ").trim();

function overzicht(dienst) {
  const dir = join(hier, dienst);
  const b = lees(join(dir, "blueprint.json"));
  const db = lees(join(dir, "doelbindingen.json"));
  const profiel = lees(join(root, "examples/modules", b.module, "profiel.json"));
  const werkstap = new Map(db.bindings.map((x) => [x.purpose + "@" + x.version, x]));
  const r = [`# Privacyoverzicht: ${b.titel}`, "",
    `Gegenereerd door \`node diensten/privacy.mjs ${dienst}\` uit het profiel \`${profiel.id}\` ${profiel.version}, de doelbindingen ${db.version} en de blueprint ${b.versie}. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.`, ""];

  r.push("## Welke gegevens", "", "| Gegeven | Veld | Categorie | Bijzonder | Bewaren |", "|---|---|---|---|---|");
  for (const [type, t] of Object.entries(profiel.types)) {
    const bewaar = t.retention ? `${duur(t.retention.keep)} na ${[].concat(t.retention.from).join(" of ")}` : "**geen termijn**";
    for (const [f, v] of Object.entries(t.schema.properties || {})) {
      const c = cats.get(v["x-persoonsgegeven"]);
      if (!c) continue;
      r.push(`| ${t.title} | \`${f}\`${v["x-vrijeTekst"] ? " (vrije tekst)" : ""} | ${c.titel} | ${c.art9 ? "**art. 9**" : c.art10 ? "**art. 10**" : ""} | ${bewaar} |`);
    }
  }

  r.push("", "## Wie schrijft wat", "", "| Handeling | Wie mag | Wat komt erin |", "|---|---|---|");
  for (const [type, a] of Object.entries(profiel.actions)) {
    const velden = Object.keys(a.input?.properties || {});
    const dicht = a.input?.additionalProperties === false ? " (niets anders)" : "";
    r.push(`| ${a.title} | \`${a.rule}\` | ${velden.length ? velden.map((v) => "`" + v + "`").join(", ") + dicht : "niets"} |`);
  }

  r.push("", "## Wie ziet wat, en waarom", "");
  for (const p of db.purposes) {
    const w = werkstap.get(p.id + "@" + p.version);
    r.push(`### ${p.title}`, "", p.description, "",
      `- **Werkstap**: ${w ? "`" + w.workflow + "`" : "geen"}${w?.processingActivity ? ` (verwerking ${w.processingActivity})` : ""}`,
      `- **Wie**: \`${p.actor}\``,
      `- **Grondslag**: ${(p.legalBasis || []).map((g) => (g.type === "art9" ? "art. 9: " : "") + g.title).join("; ")}`);
    if (p.verwerker) r.push(`- **Verwerker**: ${p.verwerker}`);
    for (const [type, acc] of Object.entries(p.access)) {
      const props = profiel.types[type]?.schema.properties || {};
      const velden = acc.fields === "*" ? Object.keys(props) : acc.fields;
      const label = (f) => "`" + f + "`" + (cats.get(props[f]?.["x-persoonsgegeven"])?.art9 ? " (art. 9)" : "");
      r.push(`- **${profiel.types[type]?.title || kort(type)}** waar \`${acc.read}\`: ${acc.fields === "*" ? "alles: " : ""}${velden.map(label).join(", ")}`);
    }
    r.push("");
  }

  // Matrix: per type, welke werkstap ziet welk geclassificeerd veld.
  r.push("## Matrix: veld per werkstap", "");
  for (const [type, t] of Object.entries(profiel.types)) {
    const props = Object.entries(t.schema.properties || {}).filter(([, v]) => v["x-persoonsgegeven"]).map(([f]) => f);
    const doelen = db.purposes.filter((p) => p.access[type]);
    if (!props.length || !doelen.length) continue;
    const ws = doelen.map((p) => werkstap.get(p.id + "@" + p.version)?.workflow || p.title);
    r.push(`**${t.title}**`, "", `| Veld | ${ws.join(" | ")} |`, `|---|${ws.map(() => "---").join("|")}|`);
    for (const f of props) r.push(`| \`${f}\` | ${doelen.map((p) => (p.access[type].fields === "*" || p.access[type].fields.includes(f) ? "ja" : "")).join(" | ")} |`);
    r.push("");
  }

  const open = [];
  for (const [type, t] of Object.entries(profiel.types)) {
    if (!t.retention) open.push(`${t.title}: geen bewaartermijn.`);
    for (const [f, v] of Object.entries(t.schema.properties || {}))
      if (v["x-vrijeTekst"] && cats.get(v["x-persoonsgegeven"])?.art9) open.push(`\`${f}\` is vrije tekst en kan bijzondere gegevens bevatten. Een schema houdt dat niet tegen; alleen het formulier kan erom vragen het weg te laten.`);
  }
  for (const p of db.purposes) for (const g of p.legalBasis || []) if (/nog te/i.test(g.title)) open.push(`${p.title}: ${g.type === "art9" ? "art. 9-uitzondering" : "grondslag"} nog niet vastgesteld ("${g.title}").`);
  open.push("De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).");
  open.push("Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).");
  r.push("## Nog open", "", ...open.map((o) => "- " + o), "");
  writeFileSync(join(dir, "PRIVACY.md"), r.join("\n"));
  return `${dienst}/PRIVACY.md`;
}

const wie = process.argv[2] ? [process.argv[2]] : readdirSync(hier).filter((d) => existsSync(join(hier, d, "doelbindingen.json")));
for (const d of wie) console.log(overzicht(d));
