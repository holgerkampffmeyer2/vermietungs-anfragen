import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const placeholders = JSON.parse(readFileSync(resolve(root, "template/placeholders.json"), "utf8"));
const templateMap = JSON.parse(readFileSync(resolve(root, "config/template-map.json"), "utf8"));
let failed = false;

for (const [name, config] of Object.entries(placeholders.templates)) {
  const html = readFileSync(resolve(root, "template", name), "utf8");
  const used = [...new Set([...html.matchAll(/\{\{[A-Z_]+\}\}/g)].map((m) => m[0]))].sort();
  const known = Object.keys(config.tokens).sort();
  const missing = used.filter((token) => !known.includes(token));
  const unused = known.filter((token) => !used.includes(token));

  // Cross-check with template-map.json only for angebot-mietvertrag.html
  let missingInMap = [];
  let missingInPlaceholders = [];
  if (name === "angebot-mietvertrag.html") {
    const mapFields = templateMap.fields.map((f) => f.token).sort();
    const mapCalculated = templateMap.calculated.map((c) => c.token).sort();
    const allMapTokens = [...mapFields, ...mapCalculated].sort();
    // BETREFF and POSITIONEN are derived/computed, not in data block
    const expectedMissing = ["{{BETREFF}}", "{{POSITIONEN}}"];
    missingInMap = used.filter((token) => !allMapTokens.includes(token) && !expectedMissing.includes(token));
    missingInPlaceholders = allMapTokens.filter((token) => !used.includes(token));
  }

  if (missing.length || unused.length || missingInMap.length || missingInPlaceholders.length) {
    failed = true;
    if (missing.length) console.error(`${name}: fehlt in placeholders.json=${missing.join(",")}`);
    if (unused.length) console.error(`${name}: unbenutzt in HTML=${unused.join(",")}`);
    if (missingInMap.length) console.error(`${name}: fehlt in template-map.json=${missingInMap.join(",")}`);
    if (missingInPlaceholders.length) console.error(`${name}: fehlt in HTML (template-map)=${missingInPlaceholders.join(",")}`);
  } else {
    console.log(`${name}: ${used.length} Tokens OK`);
  }
}

for (const asset of Object.values(placeholders.assets)) {
  const target = resolve(root, "template", asset);
  if (!existsSync(target)) {
    failed = true;
    console.error(`Asset fehlt: ${asset}`);
  }
}

process.exit(failed ? 1 : 0);
