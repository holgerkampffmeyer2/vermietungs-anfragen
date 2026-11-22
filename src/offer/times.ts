export interface RentalTimes {
  pickupDate: string;
  pickupTime: string;
  returnDate: string;
  returnTime: string;
}

function parseDateValue(value: string): [number, number, number] | null {
  const trimmed = value.trim();
  const german = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(trimmed);
  if (german) {
    return [Number(german[1]), Number(german[2]), Number(german[3])];
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (iso) {
    return [Number(iso[3]), Number(iso[2]), Number(iso[1])];
  }
  return null;
}

function format(day: number, month: number, year: number): string {
  return [day, month, year].map((part) => String(part).padStart(2, "0")).join(".");
}

/**
 * Das Website-Formular liefert nur ein Mietdatum; Abholung 17:00,
 * Rückgabe am Folgetag 12:00. Alle Werte sind im CLI überschreibbar.
 */
export function defaultTimes(miettermin: string, pickupTime: string, returnTime: string): RentalTimes | null {
  const parsed = parseDateValue(miettermin);
  if (!parsed) {
    return null;
  }
  const [day, month, year] = parsed;
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return {
    pickupDate: format(day, month, year),
    pickupTime,
    returnDate: format(next.getUTCDate(), next.getUTCMonth() + 1, next.getUTCFullYear()),
    returnTime
  };
}
