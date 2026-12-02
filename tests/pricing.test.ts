import { describe, expect, it } from "vitest";
import {
  centsToEuros,
  eurosToCents,
  formatVatPercent,
  grossFromNet,
  netFromGross,
  parseVatPercent,
  priceFromInput,
  rateFromEnv,
  totalsFor
} from "../src/offer/pricing.js";

describe("Preisberechnung", () => {
  it("parst deutsche Geldbeträge in Cent", () => {
    expect(eurosToCents("120,00 €")).toEqual({ ok: true, value: 12_000 });
    expect(eurosToCents("1.234,56 €")).toEqual({ ok: true, value: 123_456 });
    expect(eurosToCents("0,01")).toEqual({ ok: true, value: 1 });
    expect(eurosToCents(120)).toEqual({ ok: true, value: 12_000 });
    expect(eurosToCents("120.00")).not.toBeNull(); // returns Result
    expect(centsToEuros(12_000)).toBe("120,00 €");
  });

  it("rechnet Netto und Brutto kaufmännisch auf Cent genau", () => {
    expect(rateFromEnv("0.19")).toBe(1900);
    expect(parseVatPercent("19 %")).toEqual({ ok: true, value: 1900 });
    expect(formatVatPercent(1900)).toBe("19 %");
    expect(grossFromNet(10_000, 1900)).toBe(11_900);
    expect(netFromGross(12_000, 1900)).toBe(10_084);
    expect(netFromGross(1, 1900)).toBe(1);
  });

  it("behält den eingegebenen Brutto-Wert bei", () => {
    const result = priceFromInput("", "120,00 €", 1900, "Position 1");
    expect(result).toEqual({ ok: true, netCents: 10_084, grossCents: 12_000, input: "gross" });
  });

  it("behält den eingegebenen Netto-Wert bei", () => {
    const result = priceFromInput("100,00", "", 1900, "Position 1");
    expect(result).toEqual({ ok: true, netCents: 10_000, grossCents: 11_900, input: "net" });
  });

  it("meldet widersprüchliche und fehlende Preise", () => {
    const conflict = priceFromInput("50,00", "120,00 €", 1900, "Position 2");
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) {
      expect(conflict.error).toContain("Position 2");
    }
    expect(priceFromInput("", "", 1900, "Position 3")).toEqual({
      ok: false,
      error: "Position 3: Netto oder Brutto muss angegeben werden"
    });
  });

  it("bildet Summen aus Zeilen und leitet MwSt als Differenz ab", () => {
    const positionen = [
      { description: "A", quantity: 1, unit: "pauschal", vatBasisPoints: 1900, netCents: 10_084, grossCents: 12_000, priceInput: "gross" as const },
      { description: "B", quantity: 1, unit: "pauschal", vatBasisPoints: 1900, netCents: 5_042, grossCents: 6_000, priceInput: "gross" as const }
    ];
    expect(totalsFor(positionen, 15_000)).toEqual({
      nettoCents: 15_126,
      mwstCents: 2_874,
      bruttoCents: 18_000,
      gesamtCents: 33_000
    });
  });

  it("verwendet bei der Kaution 0 % MwSt", () => {
    expect(totalsFor([], 15_000).gesamtCents).toBe(15_000);
    expect(rateFromEnv("0")).toBe(0);
  });
});
