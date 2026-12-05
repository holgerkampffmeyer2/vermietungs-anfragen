import { createHash } from "node:crypto";
import type { OfferData } from "../domain.js";

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((key) => [key, canonical((value as Record<string, unknown>)[key])])
    );
  }
  return value;
}

/** Stabiler Hash über den gesamten Angebotsdatensatz (Felder, Positionen, Summen). */
export function hashOfferData(data: OfferData): string {
  return createHash("sha256")
    .update(JSON.stringify(canonical(data)))
    .digest("hex")
    .slice(0, 16);
}
