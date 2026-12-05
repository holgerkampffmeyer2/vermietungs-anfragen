import { describe, expect, it } from "vitest";
import { hashOfferData } from "../src/offer/hash.js";
import { sampleData } from "./support.js";

describe("hashOfferData", () => {
  it("ist deterministisch für denselben Datensatz", () => {
    expect(hashOfferData(sampleData())).toBe(hashOfferData(sampleData()));
  });

  it("ändert sich, wenn sich eine Position ändert", () => {
    const data = sampleData();
    const before = hashOfferData(data);
    data.positionen[0]!.grossCents = 12_100;
    expect(hashOfferData(data)).not.toBe(before);
  });

  it("ändert sich, wenn sich ein Feld ändert", () => {
    const data = sampleData();
    const before = hashOfferData(data);
    data.fields.DATUM = "23.11.2026";
    expect(hashOfferData(data)).not.toBe(before);
  });

  it("ignoriert die Schlüsselreihenfolge", () => {
    const a = sampleData();
    const b = sampleData();
    const reordered = {
      totals: b.totals,
      positionen: b.positionen,
      fields: Object.fromEntries(Object.entries(b.fields).reverse()) as typeof b.fields
    };
    expect(hashOfferData(a)).toBe(hashOfferData(reordered));
  });
});
