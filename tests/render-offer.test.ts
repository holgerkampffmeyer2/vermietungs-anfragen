import { describe, expect, it } from "vitest";
import { renderOfferHtml } from "../src/offer/render.js";
import { centsToEuros } from "../src/offer/pricing.js";
import { offerTemplate, sampleData } from "./support.js";

function pages(html: string): [string, string] {
  const parts = html.split('<main class="page page--mono">');
  expect(parts).toHaveLength(3);
  return [parts[1] ?? "", parts[2] ?? ""];
}

describe("Renderer", () => {
  it("erzeugt beide Seiten aus demselben Datensatz", () => {
    const [offer, contract] = pages(renderOfferHtml(offerTemplate(), sampleData()));
    for (const value of ["05.12.2026", "17:00", "06.12.2026", "12:00", "150,00 €", "A-261122-01"]) {
      expect(offer).toContain(value);
      expect(contract).toContain(value);
    }
  });

  it("übernimmt eine geänderte Kaution auf beiden Seiten", () => {
    const data = sampleData();
    data.fields.KAUTION = "200,00 €";
    data.totals.gesamtCents = data.totals.bruttoCents + 20_000;
    const [offer, contract] = pages(renderOfferHtml(offerTemplate(), data));
    expect(offer).toContain("200,00 €");
    expect(contract).toContain("200,00 €");
    expect(offer).toContain(centsToEuros(data.totals.gesamtCents));
  });

  it("escaped Kundendaten und erzeugt Positionen inklusive Kaution", () => {
    const data = sampleData();
    data.fields.KUNDE_NAME = '<script>alert("x")</script>';
    const html = renderOfferHtml(offerTemplate(), data);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(html).toContain("Mietgebühr LD Maui 28 G3 (Paar)");
    expect(html).toContain("19 %");
    expect(html).toContain("0 %");
    expect(html).not.toMatch(/\{\{[A-Z_]+\}\}/);
  });
});
