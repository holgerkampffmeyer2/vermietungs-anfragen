import type { AppConfig } from "../config.js";
import { loadOffers } from "../state.js";
import { parseGermanDate, todayGerman, formatGermanDate } from "../util/date.js";

export async function commandExpire(_args: unknown, config: AppConfig): Promise<void> {
  const today = todayGerman();
  const offers = (await loadOffers(config.paths.state)).filter((o) => o.status === "angebot" || o.status === "vorbereitet");
  const expired = offers.filter((o) => {
    const pickup = o.offerData?.fields.ABHOL_DATUM ?? o.inquiry.pickupDate;
    const d = parseGermanDate(pickup);
    if (!d) return false;
    const reservedUntil = new Date(d.getTime() - config.config.booking.reservationDays * 24 * 3600_000);
    return reservedUntil < new Date(today.split(".").reverse().join("-") + "T00:00:00Z");
  });
  if (expired.length === 0) { console.log("Keine abgelaufenen Reservierungen."); return; }
  for (const o of expired) {
    const pickup = o.offerData?.fields.ABHOL_DATUM ?? o.inquiry.pickupDate;
    const d = parseGermanDate(pickup);
    const reservedUntil = d ? new Date(d.getTime() - config.config.booking.reservationDays * 24 * 3600_000) : null;
    const until = reservedUntil ? formatGermanDate(reservedUntil) : "?";
    console.log(`${o.number} | ${o.status} | ${o.inquiry.name} | Abholung ${pickup} | reserviert bis ${until} | abgelaufen`);
  }
}
