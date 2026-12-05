import { describe, expect, it } from "vitest";
import type { DocParagraph } from "../src/google/docs.js";
import { findParagraphRange } from "../src/google/docs.js";

const paragraphs: DocParagraph[] = [
  { text: "Kopf\n", startIndex: 1, endIndex: 6 },
  { text: "DATEN (vom Tool gelesen)\n", startIndex: 6, endIndex: 32 },
  { text: "Angebotsnummer: A-261122-01\n", startIndex: 32, endIndex: 60 },
  { text: "ENDE DATEN\n", startIndex: 60, endIndex: 71 },
  { text: "Fuß\n", startIndex: 71, endIndex: 75 }
];

describe("findParagraphRange", () => {
  it("findet den Bereich zwischen Start- und Endmarker", () => {
    expect(findParagraphRange(paragraphs, "DATEN (vom Tool gelesen)", "ENDE DATEN"))
      .toEqual({ startIndex: 6, endIndex: 71 });
  });

  it("akzeptiert umgebende Leerzeichen", () => {
    const padded: DocParagraph[] = [
      { text: "  DATEN  \n", startIndex: 1, endIndex: 12 },
      { text: " ENDE DATEN \n", startIndex: 12, endIndex: 25 }
    ];
    expect(findParagraphRange(padded, "DATEN", "ENDE DATEN")).toEqual({ startIndex: 1, endIndex: 25 });
  });

  it("gibt null zurück, wenn ein Marker fehlt", () => {
    expect(findParagraphRange(paragraphs, "FEHLT", "ENDE DATEN")).toBeNull();
    expect(findParagraphRange(paragraphs, "DATEN (vom Tool gelesen)", "FEHLT")).toBeNull();
  });

  it("gibt null zurück, wenn die Reihenfolge ungültig ist", () => {
    expect(findParagraphRange(paragraphs, "ENDE DATEN", "DATEN (vom Tool gelesen)")).toBeNull();
  });
});
