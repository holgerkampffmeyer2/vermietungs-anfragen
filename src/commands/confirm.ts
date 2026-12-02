import type { CliArgs } from "../cli.js";
import { isDryRun } from "../cli.js";
import type { AppConfig } from "../config.js";
import { createOAuthClient } from "../google/auth.js";
import { calendarClient, patchEventSummary } from "../google/calendar.js";
import { confirm } from "../prompt.js";
import { loadOffers, upsertOffer } from "../state.js";

function title(template: string, mieter: string, technik: string): string {
  return template.replace("{mieter}", mieter).replace("{technik}", technik);
}

export async function commandConfirm(args: CliArgs, config: AppConfig): Promise<void> {
  const number = args.positionals[0];
  if (!number) throw new Error("Verwendung: confirm <angebotsnummer> [--dry-run]");
  const offer = (await loadOffers(config.paths.state)).find((e) => e.number === number);
  if (!offer) throw new Error(`Angebot ${number} nicht gefunden`);
  if (!offer.offerData) throw new Error(`Angebot ${number} hat keine Angebotsdaten`);
  const data = offer.offerData;
  const calCfg = config.config.calendar;
  const blockTitle = title(calCfg.rentalTitleTemplate, data.fields.KUNDE_NAME, data.fields.TECHNIK);
  const prTitle = title(calCfg.pickupReturnRentalTitleTemplate, data.fields.KUNDE_NAME, data.fields.TECHNIK);

  console.log(`Angebot ${number} (${offer.status})`);
  console.log(` - Block: ${offer.calendarAllDayEventId ?? "fehlt"} → "${blockTitle}"`);
  console.log(` - Abholung/Rückgabe: ${offer.calendarPickupReturnEventId ?? "fehlt"} → "${prTitle}"`);
  console.log(" - Status → bestätigt");
  if (isDryRun(args)) { console.log("\nDry-Run: es wurde nichts geschrieben."); return; }
  if (!await confirm("Zusage bestätigen und Kalendertermine umbenennen?")) { console.log("Abgebrochen."); return; }

  const auth = createOAuthClient(config.paths.clientSecret);
  const cal = calendarClient(auth);
  const calendarId = config.env.CALENDAR_ID;
  if (offer.calendarAllDayEventId) await patchEventSummary(cal, calendarId, offer.calendarAllDayEventId, blockTitle);
  if (offer.calendarPickupReturnEventId) await patchEventSummary(cal, calendarId, offer.calendarPickupReturnEventId, prTitle);
  offer.status = "bestätigt";
  await upsertOffer(config.paths.state, offer);
  console.log(`\nBestätigt: ${number}`);
}
