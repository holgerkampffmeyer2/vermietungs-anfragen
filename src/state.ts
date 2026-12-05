import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { OfferState } from "./domain.js";
import { hashOfferData } from "./offer/hash.js";

interface Counter {
  date: string;
  last: number;
}

async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const { readFile } = await import("node:fs/promises");
    const content = await readFile(path, "utf8");
    return JSON.parse(content) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const { writeFile } = await import("node:fs/promises");
  await writeFile(path, JSON.stringify(value, null, 2), { mode: 0o600 });
}

export async function loadOffers(path: string): Promise<OfferState[]> {
  return readJson<OfferState[]>(path, []);
}

export async function saveOffers(path: string, offers: OfferState[]): Promise<void> {
  await writeJson(path, offers);
}

export async function upsertOffer(path: string, offer: OfferState): Promise<void> {
  const offers = await loadOffers(path);
  const index = offers.findIndex((entry) => entry.number === offer.number);
  if (index >= 0) {
    offers[index] = offer;
  } else {
    offers.push(offer);
  }
  await saveOffers(path, offers);
}

export async function nextOfferNumber(counterPath: string, now = new Date(), persist = true): Promise<string> {
  const date = [now.getFullYear() % 100, now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("");
  const counter = await readJson<Counter>(counterPath, { date, last: 0 });
  const last = counter.date === date ? counter.last + 1 : 1;
  if (persist) {
    await writeJson(counterPath, { date, last });
  }
  return `A-${date}-${String(last).padStart(2, "0")}`;
}

export function hasStep(offer: OfferState, step: string): boolean {
  return offer.completedSteps.includes(step);
}

export function markStep(offer: OfferState, step: string): void {
  if (!hasStep(offer, step)) {
    offer.completedSteps.push(step);
  }
}

export type StaleArtifact = "pdf" | "calendar" | "draft";

/** Artefakte, deren gespeicherter Datenstand nicht mehr zu `offer.offerData` passt. */
export function staleFinalizeSteps(offer: OfferState): StaleArtifact[] {
  if (!offer.offerData) {
    return [];
  }
  const current = hashOfferData(offer.offerData);
  const stale: StaleArtifact[] = [];
  if (offer.pdfDataHash && offer.pdfDataHash !== current) {
    stale.push("pdf");
  }
  if (offer.calendarDataHash && offer.calendarDataHash !== current) {
    stale.push("calendar");
  }
  if (offer.draftDataHash && offer.draftDataHash !== current) {
    stale.push("draft");
  }
  return stale;
}
