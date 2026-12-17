// Controle van een dienst: houdt blueprint, module, doelbindingen en klantreis-tests bij elkaar.
//
//   node diensten/controle.mjs              alle diensten
//   node diensten/controle.mjs --tabel kwijtschelding   blueprint als markdowntabel
//
// Fouten (exit 1): onbekend bouwblok, handeling of vraag; een werkstap zonder of met meer dan
// één doelbinding; een doelbinding met velden die niet in het schema staan.
// Waarschuwingen: wat het profiel ruimer toestaat dan de doelbinding (de engine dwingt de
// doelbindingen nog niet af), handelingen zonder stap, gebouwde stappen zonder test.

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const hier = dirname(fileURLToPath(import.meta.url));
const root = join(hier, "..");
const lees = (p) => JSON.parse(readFileSync(p, "utf8"));

const categorieen = new Map(lees(join(hier, "gegevenscategorieen.json")).categorieen.map((c) => [c.id, c]));
const blokken = new Set(lees(join(hier, "bouwblokken.json")).bouwblokken.map((b) => b.id));

// Alle handelingen uit alle moduleprofielen, plus het basisprofiel (openevents.*).
const modulesDir = join(root, "examples/modules");
const handelingen = new Map();
for (const m of readdirSync(modulesDir)) {
  const pf = join(modulesDir, m, "profiel.json");
  if (existsSync(pf)) for (const a of Object.keys(lees(pf).actions || {})) handelingen.set(a, m);
}
const bestaatHandeling = (t) => handelingen.has(t) || t.startsWith("openevents.");
// Types uit alle modules: een dienst gebruikt ook gedeelde modules (toetsen, uitbetaling).
const alleTypes = new Map();
for (const m of readdirSync(modulesDir)) {
  const pf = join(modulesDir, m, "profiel.json");
  if (existsSync(pf)) for (const [t, def] of Object.entries(lees(pf).types || {})) alleTypes.set(t, def);
}

function tabel(b) {
  const regels = ["| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |", "|---|---|---|---|---|---|---|---|---|"];
  for (const s of b.stappen) {
    const hs = [...(s.handelingen || []).map((h) => "`" + h.split(".").slice(-1)[0] + "`"), ...(s.vragen || []).map((v) => "vraag `" + v.split("/")[1] + "`")];
    if (s.ontbreekt) hs.push("**ontbreekt**");
    regels.push(`| ${s.fase} | ${s.id} | ${s.bouwblok} | ${s.klant} | ${s.frontstage} | ${s.backstage} | ${s.ondersteunend} | ${hs.join(", ")} | ${s.werkstap || ""} |`);
  }
  return regels.join("\n");
}

function controleer(dienst) {
  const dir = join(hier, dienst);
  const fout = [], let_op = [];
  const b = lees(join(dir, "blueprint.json"));
  const db = lees(join(dir, "doelbindingen.json"));
  const mdir = join(modulesDir, b.module);
  const manifest = lees(join(mdir, "module.json"));
  const profiel = lees(join(mdir, "profiel.json"));
  if (profiel.id !== b.profiel) fout.push(`blueprint noemt profiel ${b.profiel}, module heeft ${profiel.id}`);

  // 1. Stappen: bouwblok, handelingen, vragen.
  const inBlueprint = new Set();
  for (const s of b.stappen) {
    if (!blokken.has(s.bouwblok)) fout.push(`stap ${s.id}: onbekend bouwblok ${s.bouwblok}`);
    if (!b.fasen.includes(s.fase)) fout.push(`stap ${s.id}: onbekende fase ${s.fase}`);
    for (const h of s.handelingen || []) {
      if (!bestaatHandeling(h)) fout.push(`stap ${s.id}: handeling ${h} bestaat in geen profiel`);
      inBlueprint.add(h);
    }
    for (const v of s.vragen || []) {
      const [m, naam] = v.split("/");
      const man = existsSync(join(modulesDir, m, "module.json")) ? lees(join(modulesDir, m, "module.json")) : {};
      if (!(man.vragen || {})[naam]) fout.push(`stap ${s.id}: vraag ${v} bestaat niet`);
    }
  }
  for (const a of Object.keys(profiel.actions)) if (!inBlueprint.has(a)) let_op.push(`handeling ${a} staat bij geen stap`);

  // 2. Werkstappen en doelbindingen: precies één binding per werkstap.
  const werkstappen = new Set(b.stappen.map((s) => s.werkstap).filter(Boolean));
  const doelen = new Map(db.purposes.map((p) => [p.id + "@" + p.version, p]));
  for (const w of werkstappen) {
    const n = db.bindings.filter((x) => x.workflow === w);
    if (n.length !== 1) fout.push(`werkstap ${w}: ${n.length} doelbindingen (precies één nodig)`);
    else if (!doelen.has(n[0].purpose + "@" + n[0].version)) fout.push(`werkstap ${w}: doel ${n[0].purpose}@${n[0].version} bestaat niet`);
  }
  for (const x of db.bindings) if (!werkstappen.has(x.workflow)) let_op.push(`doelbinding voor werkstap ${x.workflow} wordt in de blueprint niet gebruikt`);

  // 3. Doelbindingen tegen het profiel: velden bestaan, en is het profiel ruimer?
  const filters = [];
  for (const p of db.purposes) {
    for (const [type, acc] of Object.entries(p.access)) {
      const t = profiel.types[type] || alleTypes.get(type);
      if (!t) { fout.push(`${p.title}: type ${type} niet in profiel`); continue; }
      const props = Object.keys(t.schema.properties || {});
      if (acc.fields !== "*") for (const f of acc.fields) if (!props.includes(f)) fout.push(`${p.title}: veld ${f} niet in ${type}`);
      const regel = (t.rules.fields || []).find((r) => r.when === p.actor);
      const profielVelden = regel ? regel.show : "*";
      if (acc.fields !== "*" && profielVelden === "*") let_op.push(`${type} voor "${p.actor}": profiel toont alle velden, doelbinding alleen ${acc.fields.join(", ")}`);
      else if (acc.fields !== "*") {
        const extra = profielVelden.filter((f) => !acc.fields.includes(f));
        const mist = acc.fields.filter((f) => !profielVelden.includes(f));
        if (extra.length) let_op.push(`${type} voor "${p.actor}": profiel toont ook ${extra.join(", ")}`);
        if (mist.length) fout.push(`${type} voor "${p.actor}": doelbinding geeft ${mist.join(", ")}, profiel niet`);
      }
      if (acc.read !== "true") filters.push(`${p.title} (${type.split(".").pop()}): ${acc.read}`);
    }
  }

  // 3b. Classificatie: bekende categorieën, art. 9 vraagt een art9-grondslag, vrije tekst, bewaartermijn.
  for (const [type, t] of Object.entries(profiel.types)) {
    const props = t.schema.properties || {};
    const geclass = Object.entries(props).filter(([, v]) => v["x-persoonsgegeven"]);
    for (const [f, v] of geclass) {
      const c = categorieen.get(v["x-persoonsgegeven"]);
      if (!c) fout.push(`${type}.${f}: onbekende categorie ${v["x-persoonsgegeven"]}`);
      else if (c.art9 && v["x-vrijeTekst"]) let_op.push(`${type}.${f}: vrij tekstveld dat bijzondere gegevens kan bevatten; alleen minimaliseren in het formulier helpt`);
    }
    if (!geclass.length) let_op.push(`${type}: geen velden geclassificeerd (x-persoonsgegeven)`);
    if (!t.retention) let_op.push(`${type}: geen bewaartermijn (retention)`);
  }
  for (const p of db.purposes) {
    const art9 = (p.legalBasis || []).filter((g) => g.type === "art9");
    for (const [type, acc] of Object.entries(p.access)) {
      const props = (profiel.types[type] || alleTypes.get(type))?.schema.properties || {};
      const velden = acc.fields === "*" ? Object.keys(props) : acc.fields;
      const bijzonder = velden.filter((f) => categorieen.get(props[f]?.["x-persoonsgegeven"])?.art9);
      if (!bijzonder.length) continue;
      if (!art9.length) fout.push(`${p.title}: toont bijzondere gegevens (${type}: ${bijzonder.join(", ")}) zonder art9-grondslag`);
      else if (art9.some((g) => /nog te/i.test(g.title))) let_op.push(`${p.title}: art. 9-uitzondering nog te bepalen (${bijzonder.join(", ")})`);
    }
  }

  if (filters.length) let_op.push(`${filters.length} leesfilters uit de doelbindingen dwingt de engine nog niet af; het profiel leest ruimer`);

  // 3c. Juridische context: verwijzingen kloppen, elke beslis- of termijnstap heeft een regel.
  const jurPad = join(dir, "juridisch.json");
  if (!existsSync(jurPad)) let_op.push("geen juridisch.json: een LLM heeft dan geen juridische context");
  else {
    const jur = lees(jurPad);
    const bronIds = new Set(jur.bronnen.map((x) => x.id));
    const stapIds = new Set(b.stappen.map((x) => x.id));
    const gedekt = new Set();
    for (const r of jur.regels) {
      for (const id of r.bronnen) if (!bronIds.has(id)) fout.push(`regel ${r.id}: onbekende bron ${id}`);
      for (const id of r.stappen) { if (!stapIds.has(id)) fout.push(`regel ${r.id}: onbekende stap ${id}`); gedekt.add(id); }
      for (const h of r.handelingen) if (!bestaatHandeling(h)) fout.push(`regel ${r.id}: handeling ${h} bestaat niet`);
      if (!r.bronnen.length && r.soort !== "demo" && r.soort !== "organisatie-eis") let_op.push(`regel ${r.id}: geen bron`);
    }
    for (const w of werkstappen) if (!jur.doelgroepen?.[w]) let_op.push(`werkstap ${w}: geen doelgroep in juridisch.json`);
    const moetRegel = ["besluiten", "termijn-bewaken", "aanvullen", "beoordelen", "rechtsmiddel"];
    for (const s of b.stappen) if (moetRegel.includes(s.bouwblok) && !gedekt.has(s.id)) let_op.push(`stap ${s.id} (${s.bouwblok}) heeft geen juridische regel`);
    const teVerifieren = jur.bronnen.filter((x) => x.gecontroleerd === "te verifiëren").map((x) => x.id);
    if (teVerifieren.length) let_op.push(`bronnen te verifiëren: ${teVerifieren.join(", ")}`);
  }

  // 4. Klantreis-tests: elke gebouwde handeling van de module komt in een test voor.
  const testDir = join(mdir, "tests");
  const gedaan = new Set();
  for (const f of existsSync(testDir) ? readdirSync(testDir) : [])
    for (const s of lees(join(testDir, f)).stappen || []) if (s.doe) gedaan.add(s.doe);
  const alleenSysteem = (h) => /^actor\('rol'\) = 'systeem'$/.test(profiel.actions[h]?.rule || "");
  for (const h of inBlueprint) if (handelingen.get(h) === b.module && !gedaan.has(h) && !alleenSysteem(h)) let_op.push(`handeling ${h} heeft geen test`);
  for (const s of b.stappen) if (s.ontbreekt) let_op.push(`stap ${s.id} ontbreekt: ${s.ontbreekt}`);

  return { dienst, titel: b.titel, module: `${manifest.id} ${manifest.version}`, stappen: b.stappen.length, werkstappen: werkstappen.size, fout, let_op };
}

const args = process.argv.slice(2);
if (args[0] === "--tabel") {
  console.log(tabel(lees(join(hier, args[1], "blueprint.json"))));
} else {
  const diensten = readdirSync(hier).filter((d) => existsSync(join(hier, d, "blueprint.json")));
  let fouten = 0;
  for (const d of diensten) {
    const r = controleer(d);
    console.log(`\n${r.titel} (${r.dienst}, module ${r.module}): ${r.stappen} stappen, ${r.werkstappen} werkstappen`);
    for (const f of r.fout) console.log("  FOUT    " + f);
    for (const w of r.let_op) console.log("  let op  " + w);
    if (!r.fout.length) console.log("  ok");
    fouten += r.fout.length;
  }
  process.exit(fouten ? 1 : 0);
}
