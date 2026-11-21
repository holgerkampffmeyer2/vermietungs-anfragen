import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const doc = JSON.parse(readFileSync(resolve(root, "template/placeholders.json"), "utf8"));
let failed = false;

for (const [name, config] of Object.entries(doc.templates)) {
  const html = readFileSync(resolve(root, "template", name), "utf8");
  const used = [...new Set([...html.matchAll(/\{\{[A-Z_]+\}\}/g)].map((m) => m[0]))].sort();
  const known = Object.keys(config.tokens).sort();
  const missing = used.filter((token) => !known.includes(token));
  const unused = known.filter((token) => !used.includes(token));

  if (missing.length || unused.length) {
    failed = true;
    console.error(`${name}: fehlt=${missing.join(",") || "-"} unbenutzt=${unused.join(",") || "-"}`);
  } else {
    console.log(`${name}: ${used.length} Tokens OK`);
  }
}

for (const asset of Object.values(doc.assets)) {
  const target = resolve(root, "template", asset);
  if (!existsSync(target)) {
    failed = true;
    console.error(`Asset fehlt: ${asset}`);
  }
}

process.exit(failed ? 1 : 0);
