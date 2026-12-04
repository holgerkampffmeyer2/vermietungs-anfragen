import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { OfferData } from "../src/domain.js";
import type { TemplateMap } from "../src/offer/data.js";
import { totalsFor } from "../src/offer/pricing.js";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function loadSchema(): TemplateMap {
  return JSON.parse(readFileSync(resolve(root, "config/template-map.json"), "utf8")) as TemplateMap;
}

export function offerTemplate(): string {
  return readFileSync(resolve(root, "template/angebot-mietvertrag.html"), "utf8");
}

export function sampleData(): OfferData {
  const positionen = [{
    description: "Mietgebühr LD Maui 28 G3 (Paar)",
    quantity: 1,
    unit: "pauschal",
    vatBasisPoints: 1900,
    netCents: 10_084,
    grossCents: 12_000,
    priceInput: "gross" as const,
    subItems: ["Verbindungskabel", "Netzkabel"]
  }];
  return {
    fields: {
      ANGEBOTSNUMMER: "A-261122-01",
      BETREFF: "Angebot für LD Maui 28 G3 (Paar)",
      DATUM: "22.11.2026",
      KUNDE_NAME: "Max Mustermann",
      KUNDE_ADRESSE: "Hauptstraße 1, 70173 Stuttgart",
      TECHNIK: "LD Maui 28 G3 (Paar)",
      ANLASS: "",
      ABHOL_DATUM: "05.12.2026",
      ABHOL_UHRZEIT: "17:00",
      RUECKGABE_DATUM: "06.12.2026",
      RUECKGABE_UHRZEIT: "12:00",
      ABHOLORT: "Magellanstraße 4, 70771 Leinfelden-Echterdingen",
      KAUTION: "150,00 €"
    },
    positionen,
    totals: totalsFor(positionen, 15_000)
  };
}
