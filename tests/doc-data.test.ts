import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { OfferData } from "../src/domain.js";
import {
  extractDataBlock,
  parseDataBlock,
  serializeDataBlock,
  updateCalculatedInBlock
} from "../src/offer/data.js";
import { centsToEuros } from "../src/offer/pricing.js";
import { loadSchema, root, sampleData } from "./support.js";

const schema = loadSchema();

describe("Datenblock", () => {
  it("verwendet ausschließlich dokumentierte Tokens", () => {
    const placeholders = JSON.parse(
      readFileSync(resolve(root, "template/placeholders.json"), "utf8")
    ) as { templates: Record<string, { tokens: Record<string, string> }> };
    const documented = Object.keys(placeholders.templates["angebot-mietvertrag.html"].tokens);
    for (const rule of [...schema.fields, ...schema.calculated]) {
      expect(documented).toContain(rule.token);
    }
  });

  it("trennt Eingabe, Positionen und berechnete Werte sichtbar voneinander", () => {
    const block = serializeDataBlock(sampleData(), schema);
    expect(block).toContain(schema.sectionInput);
    expect(block).toContain(schema.sectionPositions);
    expect(block).toContain(schema.sectionCalculated);
    expect(block).not.toContain("Betreff:");
    expect(block).not.toContain("Technik:");
    expect(block).not.toContain("Anlass:");
  });

  it("leitet Technik und Betreff aus der ersten Position ab", () => {
    const block = serializeDataBlock(sampleData(), schema).replace(
      "Mietgebühr LD Maui 28 G3 (Paar)",
      "Mietgebühr LD Maui 28 G3 (Paar) + Sub"
    );
    const parsed = parseDataBlock(block, schema, 1900);
    expect(parsed.errors).toEqual([]);
    expect(parsed.data?.fields.TECHNIK).toBe("LD Maui 28 G3 (Paar) + Sub");
    expect(parsed.data?.fields.BETREFF).toBe("Angebot für LD Maui 28 G3 (Paar) + Sub");
  });

  it("übersteht eine Serialisierungs-Runde ohne Datenverlust", () => {
    const data = sampleData();
    const block = serializeDataBlock(data, schema);
    const parsed = parseDataBlock(block, schema, 1900);
    expect(parsed.errors).toEqual([]);
    expect(parsed.data).toEqual(data);
  });

  it("übernimmt Unterpositionen in den Datenblock und zurück", () => {
    const block = serializeDataBlock(sampleData(), schema);
    expect(block).toContain("Verbindungskabel; Netzkabel");
    const parsed = parseDataBlock(block, schema, 1900);
    expect(parsed.errors).toEqual([]);
    expect(parsed.data?.positionen[0]?.subItems).toEqual(["Verbindungskabel", "Netzkabel"]);
  });

  it("akzeptiert Legacy-Positionszeilen ohne Unterpositionen-Spalte", () => {
    const legacy = serializeDataBlock(sampleData(), schema).replace(
      " | Verbindungskabel; Netzkabel",
      ""
    );
    const parsed = parseDataBlock(legacy, schema, 1900);
    expect(parsed.errors).toEqual([]);
    expect(parsed.data?.positionen[0]?.subItems).toBeUndefined();
  });

  it("aktualisiert [ber]-Zellen auch in Legacy-Zeilen mit 6 Spalten", () => {
    const legacy = serializeDataBlock(sampleData(), schema).replace(
      " | Verbindungskabel; Netzkabel",
      ""
    );
    const edited = legacy.replace(`| ${centsToEuros(12_000)}`, `| ${centsToEuros(15_000)}`);
    const parsed = parseDataBlock(edited, schema, 1900);
    expect(parsed.data).toBeDefined();

    const updated = updateCalculatedInBlock(edited, parsed.data as OfferData, schema);
    expect(updated).toContain(`[ber] ${centsToEuros(12_605)}`);
  });

  it("übernimmt Änderungen des Menschen aus dem Doc in alle Werte", () => {
    const block = serializeDataBlock(sampleData(), schema)
      .replace("Kaution: 150,00 €", "Kaution: 200,00 €")
      .replace("Datum: 22.11.2026", "Datum: 23.11.2026")
      .replace(centsToEuros(12_000), centsToEuros(15_000));
    const parsed = parseDataBlock(block, schema, 1900);

    expect(parsed.errors).toEqual([]);
    expect(parsed.data?.fields.DATUM).toBe("23.11.2026");
    expect(parsed.data?.totals).toEqual({
      nettoCents: 12_605,
      mwstCents: 2_395,
      bruttoCents: 15_000,
      gesamtCents: 35_000
    });
    expect(parsed.data?.positionen[0]?.priceInput).toBe("gross");
  });

  it("verwendet den MwSt-Default aus der Config, wenn die Zeile leer ist", () => {
    const block = serializeDataBlock(sampleData(), schema).replace("19 % |", "|");
    expect(parseDataBlock(block, schema, 1900).data?.positionen[0]?.vatBasisPoints).toBe(1900);
  });

  it("schreibt nur [ber]-Zellen zurück und lässt Eingaben unangetastet", () => {
    const original = serializeDataBlock(sampleData(), schema);
    const edited = original.replace(`| ${centsToEuros(12_000)}`, `| ${centsToEuros(15_000)}`);
    const parsed = parseDataBlock(edited, schema, 1900);
    expect(parsed.data).toBeDefined();

    const updatedData: OfferData = parsed.data as OfferData;
    const result = updateCalculatedInBlock(edited, updatedData, schema);

    expect(result).toContain(`| ${centsToEuros(15_000)}`);
    expect(result).toContain(`[ber] ${centsToEuros(12_605)}`);
    expect(result).not.toContain(`[ber] ${centsToEuros(10_084)}`);
    expect(result).toContain("Kaution: 150,00 €");
    expect(extractDataBlock(result, schema)).not.toContain("ENDE DATEN\nENDE DATEN");
  });

  it("meldet fehlende Blöcke, falsche Datumsformate und Preiswidersprüche", () => {
    expect(parseDataBlock("kein Block", schema, 1900).errors[0]).toContain("fehlt");

    const badDate = serializeDataBlock(sampleData(), schema).replace("22.11.2026", "2026-11-22");
    expect(parseDataBlock(badDate, schema, 1900).errors.join(" ")).toContain("TT.MM.JJJJ");

    const badPrice = serializeDataBlock(sampleData(), schema).replace(
      `[ber] ${centsToEuros(10_084)}`,
      centsToEuros(5_000)
    );
    expect(parseDataBlock(badPrice, schema, 1900).errors.join(" ")).toContain("passt nicht");
  });
});
