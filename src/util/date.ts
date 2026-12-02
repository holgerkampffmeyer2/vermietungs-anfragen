/** Zentrale Datums-/Zeit-Utilities — ersetzt verstreute Duplikate in offer.ts, calendar.ts, data.ts, expire.ts, storno.ts, drive-path.ts */

const DATE_REGEX = /^(\d{2})\.(\d{2})\.(\d{4})$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Wandelt TT.MM.JJJJ in ISO YYYY-MM-DD um */
export function germanToIso(germanDate: string): string {
  const match = DATE_REGEX.exec(germanDate);
  if (!match) throw new Error(`Ungültiges Datum: ${germanDate}`);
  const [, day, month, year] = match;
  return `${year}-${month}-${day}`;
}

/** Wandelt ISO YYYY-MM-DD in TT.MM.JJJJ um */
export function isoToGerman(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) throw new Error(`Ungültiges ISO-Datum: ${isoDate}`);
  const [, year, month, day] = match;
  return `${day}.${month}.${year}`;
}

/** Prüft ob String ein gültiges Datum TT.MM.JJJJ ist */
export function isValidGermanDate(value: string): boolean {
  const match = DATE_REGEX.exec(value.trim());
  if (!match) return false;
  const [, day, month, year] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCDate() === day && date.getUTCMonth() === month - 1 && date.getUTCFullYear() === year;
}

/** Prüft ob String ein gültige Uhrzeit HH:MM ist */
export function isValidTime(value: string): boolean {
  return TIME_REGEX.test(value.trim());
}

/** Addiert Tage zu einem deutschen Datum */
export function addDays(germanDate: string, days: number): string {
  const [day, month, year] = germanDate.split(".").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return [date.getUTCDate(), date.getUTCMonth() + 1, date.getUTCFullYear()]
    .map((part) => String(part).padStart(2, "0"))
    .join(".");
}

/** Liefert den nächsten Tag als deutsches Datum */
export function nextDay(germanDate: string): string {
  return addDays(germanDate, 1);
}

/** Aktuelles Datum als TT.MM.JJJJ */
export function todayGerman(): string {
  const now = new Date();
  return [now.getDate(), now.getMonth() + 1, now.getFullYear()]
    .map((part) => String(part).padStart(2, "0"))
    .join(".");
}

/** Aktuelle Uhrzeit als HH:MM (Europe/Berlin) */
export function nowTime(): string {
  const now = new Date();
  return now.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Berlin" });
}

/** Formatiert Datum für Gmail-Suche: YYYY/MM/DD */
export function gmailDate(germanDate: string): string {
  const [day, month, year] = germanDate.split(".").map(Number);
  return `${year}/${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}`;
}

/** Parst deutsches Datum zu Date-Objekt (UTC midnight) */
export function parseGermanDate(value: string): Date | null {
  const match = DATE_REGEX.exec(value.trim());
  if (!match) return null;
  const [, day, month, year] = match.map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/** Formatiert Date als TT.MM.JJJJ */
export function formatGermanDate(date: Date): string {
  return [date.getUTCDate(), date.getUTCMonth() + 1, date.getUTCFullYear()]
    .map((part) => String(part).padStart(2, "0"))
    .join(".");
}

/** Erzeugt Datumsordner-Name nach konfiguriertem Format (Default: dd.MM.yyyy) */
export function formatDateFolder(germanDate: string, format = "dd.MM.yyyy"): string {
  if (!isValidGermanDate(germanDate)) {
    throw new Error(`Ungültiges Datum für Datumsordner: ${germanDate}`);
  }
  const [day, month, year] = germanDate.split(".").map(Number);
  return format
    .replace("dd", String(day).padStart(2, "0"))
    .replace("MM", String(month).padStart(2, "0"))
    .replace("yyyy", String(year))
    .replace("yy", String(year).slice(-2));
}

/** Prüft ob ein deutsches Datum in der Vergangenheit liegt (exkl. heute) */
export function isPastDate(germanDate: string): boolean {
  const today = todayGerman();
  return germanDate < today;
}

/** Prüft ob ein deutsches Datum heute oder in der Zukunft liegt */
export function isTodayOrFuture(germanDate: string): boolean {
  const today = todayGerman();
  return germanDate >= today;
}