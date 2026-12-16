// Index van alle flows: eigen blueprints (diensten/<dienst>/blueprint.json) en overgenomen
// klantroutes en blueprints van anderen (diensten/bronnen/*.json). Telt per bouwblok in
// hoeveel flows het voorkomt en of OpenEvents het al kan. Schrijft diensten/INDEX.md.
//
//   node diensten/index.mjs          schrijft INDEX.md
//   node diensten/index.mjs --json   alles als JSON op stdout

import { readFileSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const hier = dirname(fileURLToPath(import.meta.url));
const lees = (p) => JSON.parse(readFileSync(p, "utf8"));
const blokken = lees(join(hier, "bouwblokken.json")).bouwblokken;
const gat = (b) => /^Nog geen/.test(b.openevents);

const flows = [];
for (const d of readdirSync(hier)) {
  const f = join(hier, d, "blueprint.json");
  if (!existsSync(f)) continue;
  const b = lees(f);
  flows.push({ id: d, titel: b.titel, bron: "eigen blueprint", pad: `${d}/blueprint.json`, module: b.module, stappen: b.stappen });
}
const bronnen = join(hier, "bronnen");
for (const f of existsSync(bronnen) ? readdirSync(bronnen).filter((x) => x.endsWith(".json")) : []) {
  const b = lees(join(bronnen, f));
  for (const r of b.routes || [])
    flows.push({ id: r.id, titel: r.titel, bron: `${b.bron.uitgever}: ${b.bron.titel}`, url: b.bron.url, pad: `bronnen/${f}`, module: r.module || null, stappen: r.stappen });
}

const onbekend = [];
const perBlok = new Map(blokken.map((b) => [b.id, { blok: b, flows: new Set(), stappen: 0 }]));
for (const fl of flows)
  for (const s of fl.stappen) {
    const p = perBlok.get(s.bouwblok);
    if (!p) { onbekend.push(`${fl.id}/${s.id}: ${s.bouwblok}`); continue; }
    p.flows.add(fl.id);
    p.stappen++;
  }

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ flows, bouwblokken: [...perBlok.values()].map((p) => ({ id: p.blok.id, flows: [...p.flows], stappen: p.stappen, inOpenEvents: !gat(p.blok) })), onbekend }, null, 2));
  process.exit(onbekend.length ? 1 : 0);
}

const r = ["# Index van flows", "", "Gegenereerd door `node diensten/index.mjs`. Niet met de hand aanpassen.", "",
  `${flows.length} flows, ${flows.reduce((n, f) => n + f.stappen.length, 0)} stappen, ${blokken.length} bouwblokken.`, "",
  "## Flows", "", "| Flow | Bron | Stappen | Module in OpenEvents |", "|---|---|---|---|"];
for (const f of flows) r.push(`| ${f.titel} | ${f.url ? `[${f.bron}](${f.url})` : f.bron} | ${f.stappen.length} | ${f.module ? "`" + f.module + "`" : "geen"} |`);
r.push("", "## Bouwblokken: hoe vaak, en kan OpenEvents het al?", "", "| Bouwblok | In flows | Stappen | OpenEvents |", "|---|---|---|---|");
for (const p of [...perBlok.values()].sort((a, b) => b.flows.size - a.flows.size || b.stappen - a.stappen))
  r.push(`| ${p.blok.titel} (\`${p.blok.id}\`) | ${p.flows.size} | ${p.stappen} | ${gat(p.blok) ? "**nog niet**: " : ""}${p.blok.openevents} |`);
if (onbekend.length) r.push("", "## Onbekende bouwblokken", "", ...onbekend.map((x) => "- " + x));
writeFileSync(join(hier, "INDEX.md"), r.join("\n") + "\n");
console.log(`INDEX.md: ${flows.length} flows${onbekend.length ? `, ${onbekend.length} onbekende bouwblokken` : ""}`);
process.exit(onbekend.length ? 1 : 0);
