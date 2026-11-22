import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [templatePath, valuesPath, htmlOut, pdfOut] = process.argv.slice(2);
if (!templatePath || !valuesPath || !htmlOut) {
  console.error("Usage: node scripts/render-html.mjs <template> <values.json> <output.html> [output.pdf]");
  process.exit(1);
}

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);

const template = readFileSync(templatePath, "utf8");
const values = JSON.parse(readFileSync(valuesPath, "utf8"));
const tokens = [...new Set([...template.matchAll(/\{\{[A-Z_]+\}\}/g)].map((match) => match[0]))];
const missing = tokens.filter((token) => !(token.slice(2, -2) in values));
if (missing.length) {
  console.error("Fehlende Werte:", missing.join(", "));
  process.exit(1);
}

let html = template;
for (const token of tokens) {
  const key = token.slice(2, -2);
  html = html.replaceAll(token, key === "POSITIONEN" ? values[key] : escapeHtml(values[key]));
}

mkdirSync(dirname(resolve(htmlOut)), { recursive: true });
cpSync(resolve(dirname(templatePath), "assets"), resolve(dirname(htmlOut), "assets"), {
  recursive: true,
  force: true
});
writeFileSync(htmlOut, html);
console.log("HTML:", htmlOut);

if (pdfOut) {
  const require = createRequire("/mnt/c/work/soundundlicht-stuttgart.de/package.json");
  const { chromium } = require("playwright");
  mkdirSync(dirname(resolve(pdfOut)), { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(pathToFileURL(resolve(htmlOut)).href, { waitUntil: "load" });
  const pdf = await page.pdf({ path: pdfOut, format: "A4", printBackground: true, preferCSSPageSize: true });
  const styles = await page.evaluate(() =>
    [...document.querySelectorAll("main.page")].map((page) => ({
      bg: getComputedStyle(page).backgroundColor,
      text: getComputedStyle(page).color
    }))
  );
  const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length;
  console.log("PDF:", pdfOut, "Seiten:", pages, "Mono:", JSON.stringify(styles));
  await browser.close();
}
