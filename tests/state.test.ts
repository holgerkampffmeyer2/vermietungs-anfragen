import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nextOfferNumber } from "../src/state.js";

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
