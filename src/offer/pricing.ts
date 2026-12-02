import type { OfferTotals, PricedPosition } from "../domain.js";
import { Result, ok, err } from "../result.js";

export function eurosToCents(value: string | number): Result<number, string> {
  if (typeof value === "number") {
    return Number.isFinite(value) ? ok(Math.round(value * 100)) : err("Keine gültige Zahl");
  }
  const cleaned = value.replace(/[€\s\u00a0]/g, "");
  if (cleaned.includes(".") && !/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(cleaned)) {
    return err("Ungültiges Zahlenformat (tausender Punkt)");
  }
  const normalized = cleaned.replace(/\./g, "").replace(",", ".");
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    return err("Ungültiges Zahlenformat");
  }
  const [whole, fraction = ""] = normalized.split(".");
  return ok(Number(whole) * 100 + Number(fraction.padEnd(2, "0")));
}

export function centsToEuros(cents: number): string {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);
}

export function formatQuantity(quantity: number): string {
  return new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(quantity);
}

/** `.env` enthält den MwSt-Default als Dezimalbruch, z. B. 0.19. */
export function rateFromEnv(value: string | number | undefined): number {
  const rate = typeof value === "number" ? value : Number((value ?? "").replace(",", "."));
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) {
    throw new Error(`Ungültiger DEFAULT_VAT_RATE: ${String(value)} (erwartet 0..1)`);
  }
  return Math.round(rate * 10_000);
}

/** Die Doc-Spalte enthält z. B. "19 %", intern stehen 1900 Basispunkte. */
export function parseVatPercent(value: string): Result<number, string> {
  const normalized = value.replace(/%/g, "").replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return err("Ungültiger MwSt-Satz");
  }
  return ok(Math.round(Number(normalized) * 100));
}

export function formatVatPercent(basisPoints: number): string {
  return `${String(basisPoints / 100).replace(".", ",")} %`;
}

export function parseQuantity(value: string): Result<number, string> {
  const centsResult = eurosToCents(value);
  if (!centsResult.ok) return err(centsResult.error);
  return ok(centsResult.value / 100);
}

export function grossFromNet(netCents: number, basisPoints: number): number {
  return Math.round((netCents * (10_000 + basisPoints)) / 10_000);
}

export function netFromGross(grossCents: number, basisPoints: number): number {
  return Math.round((grossCents * 10_000) / (10_000 + basisPoints));
}

export type PriceInputResult =
  | { ok: true; netCents: number; grossCents: number; input: "net" | "gross" | "both" }
  | { ok: false; error: string };

/**
 * Genau eine Preisspalte ist Eingabe, die andere ist berechnet. Sind beide
 * angegeben, gewinnt der Brutto-Wert; weichen sie um mehr als einen Cent ab,
 * ist das ein Eingabefehler.
 */
export function priceFromInput(
  netInput: string,
  grossInput: string,
  basisPoints: number,
  rowLabel: string
): PriceInputResult {
  const netResult = netInput.trim() === "" ? null : eurosToCents(netInput);
  const grossResult = grossInput.trim() === "" ? null : eurosToCents(grossInput);

  if (netInput.trim() !== "" && !netResult!.ok) {
    return { ok: false, error: `${rowLabel}: Netto "${netInput}" ist kein gültiger Betrag` };
  }
  if (grossInput.trim() !== "" && !grossResult!.ok) {
    return { ok: false, error: `${rowLabel}: Brutto "${grossInput}" ist kein gültiger Betrag` };
  }
  const net = netResult && netResult.ok ? netResult.value : null;
  const gross = grossResult && grossResult.ok ? grossResult.value : null;
  if (net === null && gross === null) {
    return { ok: false, error: `${rowLabel}: Netto oder Brutto muss angegeben werden` };
  }
  if (net !== null && net < 0 || gross !== null && gross < 0) {
    return { ok: false, error: `${rowLabel}: negative Preise sind nicht erlaubt` };
  }

  if (gross !== null) {
    const derivedNet = netFromGross(gross, basisPoints);
    if (net !== null && Math.abs(derivedNet - net) > 1) {
      return {
        ok: false,
        error: `${rowLabel}: Netto ${centsToEuros(net)} passt nicht zu Brutto ${centsToEuros(gross)}`
      };
    }
    return { ok: true, netCents: derivedNet, grossCents: gross, input: net === null ? "gross" : "both" };
  }

  return {
    ok: true,
    netCents: net as number,
    grossCents: grossFromNet(net as number, basisPoints),
    input: "net"
  };
}

/** Summen aus den gerundeten Zeilen; MwSt immer als Differenz, nie neu hochgerechnet. */
export function totalsFor(positionen: PricedPosition[], kautionCents: number): OfferTotals {
  const nettoCents = positionen.reduce((sum, position) => sum + position.netCents, 0);
  const bruttoCents = positionen.reduce((sum, position) => sum + position.grossCents, 0);
  return {
    nettoCents,
    mwstCents: bruttoCents - nettoCents,
    bruttoCents,
    gesamtCents: bruttoCents + kautionCents
  };
}
