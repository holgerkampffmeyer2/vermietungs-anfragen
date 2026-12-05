import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { OfferState } from "../src/domain.js";
import { hashOfferData } from "../src/offer/hash.js";
import { nextOfferNumber, staleFinalizeSteps } from "../src/state.js";
import { sampleData } from "./support.js";

const now = new Date("2026-11-22T10:00:00.000Z");
const dir = mkdtempSync(join(tmpdir(), "angebote-counter-"));

describe("Angebotsnummer", () => {
  it("erhöht den Zähler nur bei persistierender Vergabe", async () => {
    const path = join(dir, "counter.json");
    expect(await nextOfferNumber(path, now, false)).toBe("A-261122-01");
    expect(existsSync(path)).toBe(false);

    writeFileSync(path, JSON.stringify({ date: "261122", last: 4 }));
    expect(await nextOfferNumber(path, now, false)).toBe("A-261122-05");
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ date: "261122", last: 4 });

    expect(await nextOfferNumber(path, now)).toBe("A-261122-05");
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ date: "261122", last: 5 });
  });
});

describe("staleFinalizeSteps", () => {
  function offer(): OfferState {
    const data = sampleData();
    const hash = hashOfferData(data);
    return {
      number: data.fields.ANGEBOTSNUMMER,
      gmailId: "mail-1",
      inquiry: {
        gmailId: "mail-1",
        source: "website",
        sender: "max@example.com",
        subject: "Anfrage",
        receivedAt: "2026-11-22",
        name: data.fields.KUNDE_NAME,
        email: "max@example.com",
        address: data.fields.KUNDE_ADRESSE,
        technique: data.fields.TECHNIK,
        pickupDate: data.fields.ABHOL_DATUM,
        pickupTime: data.fields.ABHOL_UHRZEIT,
        returnDate: data.fields.RUECKGABE_DATUM,
        returnTime: data.fields.RUECKGABE_UHRZEIT
      },
      positions: [],
      status: "angebot",
      createdAt: "2026-11-22",
      offerData: data,
      pdfDataHash: hash,
      calendarDataHash: hash,
      draftDataHash: hash,
      completedSteps: []
    };
  }

  it("meldet nichts, solange der Datenstand zum Hash passt", () => {
    expect(staleFinalizeSteps(offer())).toEqual([]);
  });

  it("meldet Artefakte, deren Datenstand veraltet ist", () => {
    const stale = offer();
    stale.offerData!.fields.DATUM = "23.11.2026";
    expect(staleFinalizeSteps(stale)).toEqual(["pdf", "calendar", "draft"]);
  });

  it("ignoriert Artefakte ohne gespeicherten Hash", () => {
    const stale = offer();
    stale.pdfDataHash = undefined;
    stale.offerData!.fields.DATUM = "23.11.2026";
    expect(staleFinalizeSteps(stale)).toEqual(["calendar", "draft"]);
  });
});
