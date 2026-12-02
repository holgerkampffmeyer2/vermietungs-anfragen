import { google } from "googleapis";
import type { GoogleAuth } from "./auth.js";
import type { OfferData } from "../domain.js";
import { withRetry } from "./retry.js";
import { germanToIso, nextDay } from "../util/date.js";

type Calendar = ReturnType<typeof google.calendar>;

interface CalendarConfig {
  timezone: string;
  blockTitleTemplate: string;
  pickupReturnTitleTemplate: string;
}

export function calendarClient(auth: GoogleAuth): Calendar {
  return google.calendar({ version: "v3", auth });
}

function title(template: string, data: OfferData): string {
  return template
    .replace("{mieter}", data.fields.KUNDE_NAME)
    .replace("{technik}", data.fields.TECHNIK);
}

async function writeEvent(
  calendar: Calendar,
  calendarId: string,
  eventId: string | undefined,
  requestBody: Record<string, unknown>
): Promise<string> {
  return withRetry(async () => {
    if (eventId) {
      const response = await calendar.events.patch({ calendarId, eventId, requestBody });
      return response.data.id ?? eventId;
    }
    const response = await calendar.events.insert({ calendarId, requestBody });
    if (!response.data.id) {
      throw new Error("Kalendertermin konnte nicht angelegt werden");
    }
    return response.data.id;
  }, undefined, { retries: 3 });
}

export async function patchEventSummary(calendar: Calendar, calendarId: string, eventId: string, summary: string): Promise<void> {
  return withRetry(async () => {
    await calendar.events.patch({ calendarId, eventId, requestBody: { summary } });
  }, undefined, { retries: 3 });
}

export async function createBlockEvent(
  calendar: Calendar,
  calendarId: string,
  config: CalendarConfig,
  data: OfferData,
  eventId?: string
): Promise<string> {
  return writeEvent(calendar, calendarId, eventId, {
    summary: title(config.blockTitleTemplate, data),
    description: `Angebot ${data.fields.ANGEBOTSNUMMER}`,
    start: { date: germanToIso(data.fields.ABHOL_DATUM) },
    end: { date: germanToIso(nextDay(data.fields.ABHOL_DATUM)) }
  });
}

export async function createPickupReturnEvent(
  calendar: Calendar,
  calendarId: string,
  config: CalendarConfig,
  data: OfferData,
  eventId?: string
): Promise<string> {
  return writeEvent(calendar, calendarId, eventId, {
    summary: title(config.pickupReturnTitleTemplate, data),
    description: `Angebot ${data.fields.ANGEBOTSNUMMER} · Abholung und Rückgabe in ${data.fields.ABHOLORT}`,
    start: {
      dateTime: `${germanToIso(data.fields.ABHOL_DATUM)}T${data.fields.ABHOL_UHRZEIT}:00`,
      timeZone: config.timezone
    },
    end: {
      dateTime: `${germanToIso(data.fields.RUECKGABE_DATUM)}T${data.fields.RUECKGABE_UHRZEIT}:00`,
      timeZone: config.timezone
    }
  });
}
