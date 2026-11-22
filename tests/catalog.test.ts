import { describe, expect, it } from "vitest";
import type { CatalogProduct } from "../src/offer/catalog.js";
import { findProduct } from "../src/offer/catalog.js";

const catalog: CatalogProduct[] = [
  { slug: "partypaket-stuttgart", title: "Partypaket", price: "ab 160€ / Tag", priceValue: 160 },
  {
    slug: "ld-icoa-party-paket",
    title: "2x ICOA Fullrange-Lautsprecher + 1x Bassreflex-PA-Subwoofer (Partypaket XL)",
    price: "ab 130€ / Tag",
    priceValue: 130
  }
];

describe("Katalogsuche", () => {
  it("bevorzugt die spezifischere Übereinstimmung", () => {
    expect(findProduct(catalog, "Partypaket XL")?.priceValue).toBe(130);
    expect(findProduct(catalog, "2x ICOA Fullrange-Lautsprecher + 1x Bassreflex-PA-Subwoofer (Partypaket XL)")?.priceValue).toBe(130);
  });
});
