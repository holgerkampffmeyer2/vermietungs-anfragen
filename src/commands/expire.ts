import type { AppConfig } from "../config.js";
import { loadOffers } from "../state.js";

function parseGermanDate(value: string): Date | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
}

export async function commandExpire(_args: unknown, config: AppConfig): Promise<void> {
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const offers = loadOffers(config.paths.state).filter((o) => o.status === "angebot" || o.status === "vorbereitet");
  const expired = offers.filter((o) => {
    const pickup = o.offerData?.fields.ABHOL_DATUM ?? o.inquiry.pickupDate;
    const d = parseGermanDate(pickup);
    if (!d) return false;
    const reservedUntil = new Date(d.getTime() - config.config.booking.reservationDays * 24 * 3600_000);
    return reservedUntil.getTime() < todayUtc;
  });
  if (expired.length === 0) { console.log("Keine abgelaufenen Reservierungen."); return; }
  for (const o of expired) {
    const pickup = o.offerData?.fields.ABHOL_DATUM ?? o.inquiry.pickupDate;
    const d = parseGermanDate(pickup);
    const reservedUntil = d ? new Date(d.getTime() - config.config.booking.reservationDays * 24 * 3600_000) : null;
    const until = reservedUntil ? [reservedUntil.getUTCDate(), reservedUntil.getUTCMonth()+1, reservedUntil.getUTCFullYear()].map(n=>String(n).padStart(2,"0")).join(".") : "?";
    console.log(`${o.number} | ${o.status} | ${o.inquiry.name} | Abholung ${pickup} | reserviert bis ${until} | abgelaufen`);
  }
}
