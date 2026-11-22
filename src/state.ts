import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { OfferState } from "./domain.js";

interface Counter {
  date: string;
  last: number;
}

function readJson<T>(path: string, fallback: T): T {
  if (!existsSync(path)) {
    return fallback;
  }
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2), { mode: 0o600 });
}

export function loadOffers(path: string): OfferState[] {
  return readJson<OfferState[]>(path, []);
}

export function saveOffers(path: string, offers: OfferState[]): void {
  writeJson(path, offers);
}

export function upsertOffer(path: string, offer: OfferState): void {
  const offers = loadOffers(path);
  const index = offers.findIndex((entry) => entry.number === offer.number);
  if (index >= 0) {
    offers[index] = offer;
  } else {
    offers.push(offer);
  }
  saveOffers(path, offers);
}

export function nextOfferNumber(counterPath: string, now = new Date(), persist = true): string {
  const date = [now.getFullYear() % 100, now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("");
  const counter = readJson<Counter>(counterPath, { date, last: 0 });
  const last = counter.date === date ? counter.last + 1 : 1;
  if (persist) {
    writeJson(counterPath, { date, last });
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
