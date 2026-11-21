import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const placeholders = JSON.parse(
  readFileSync(resolve(root, "template/placeholders.json"), "utf8")
) as {
  templates: Record<string, { tokens: Record<string, string> }>;
};

function htmlFor(name: string): string {
  return readFileSync(resolve(root, "template", name), "utf8");
}

describe("Templates", () => {
  for (const [name, config] of Object.entries(placeholders.templates)) {
    it(`${name} verwendet genau die dokumentierten Tokens`, () => {
      const html = htmlFor(name);
      const used = [...new Set([...html.matchAll(/\{\{[A-Z_]+\}\}/g)].map((m) => m[0]))].sort();
      const known = Object.keys(config.tokens).sort();

      expect(used.filter((token) => !known.includes(token))).toEqual([]);
      expect(known.filter((token) => !used.includes(token))).toEqual([]);
    });
  }

  it("Vertragsseite ist s/w und enthält acht Klauseln plus Unterschriften", () => {
    const html = htmlFor("angebot-mietvertrag.html");
    const contract = html.slice(html.indexOf('<main class="page page--mono">'));

    expect(contract).toContain('class="page page--mono"');
    expect(contract.match(/<li>/g)).toHaveLength(8);
    expect(contract).toContain('class="signatures"');
    expect(contract).toContain("{{ABHOL_DATUM}}");
    expect(contract).toContain("{{ABHOL_UHRZEIT}}");
    expect(contract).toContain("{{RUECKGABE_DATUM}}");
    expect(contract).toContain("{{RUECKGABE_UHRZEIT}}");
    expect(contract).toContain("ausschließlich bei Abholung vor Ort");
    expect(contract).toContain("80 %");
  });

  it("Vertragsseite setzt die Textfarbe explizit auf dunkel", () => {
    const css = readFileSync(resolve(root, "template/assets/document.css"), "utf8");
    const rule = css.match(/\.page--mono\s*\{[\s\S]*?\}/)?.[0] ?? "";
    expect(rule).toMatch(/color:\s*var\(--text\)/);
    expect(rule).toMatch(/--text:\s*#111111/);
  });

  it("Übergabeprotokoll ist einseitig und s/w", () => {
    const html = htmlFor("uebergabeprotokoll.html");
    expect(html).toContain('class="page page--mono"');
    expect(html).toContain('class="check-grid"');
  });
});
