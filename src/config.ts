import "dotenv/config";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { parseDrivePath } from "./google/drive-path.js";
import { rateFromEnv } from "./offer/pricing.js";
import type { TemplateMap } from "./offer/data.js";

const EnvSchema = z.object({
  GOOGLE_CLIENT_SECRET_PATH: z.string().default("./.secrets/client_secret.json"),
  GMAIL_USER: z.string().default("holger.kampffmeyer+dj@gmail.com"),
  GMAIL_WEBSITE_SUBJECT: z.string().default("Neue Anfrage von soundundlicht-stuttgart.de"),
  GMAIL_TIMEZONE: z.string().default("Europe/Berlin"),
  GMAIL_DEFAULT_LOOKBACK_DAYS: z.coerce.number().default(7),
  CALENDAR_ID: z.string().default("primary"),
  CATALOG_PATH: z.string().default("/mnt/c/work/soundundlicht-stuttgart.de/dist/marketplace.json"),
  DEFAULT_DEPOSIT_EUR: z.coerce.number().default(150),
  DEFAULT_VAT_RATE: z.string().default("0.19"),
  RESERVATION_DAYS: z.coerce.number().default(7),
  DEFAULT_PICKUP_TIME: z.string().default("17:00"),
  DEFAULT_RETURN_TIME: z.string().default("12:00"),
  DEFAULT_PICKUP_LOCATION: z.string().default("Magellanstraße 4, 70771 Leinfelden-Echterdingen"),
  PLAYWRIGHT_PROJECT_PATH: z.string().default("/mnt/c/work/soundundlicht-stuttgart.de"),
  COUNTER_PATH: z.string().default("./state/counter.json"),
  OFFERS_STATE_PATH: z.string().default("./state/offers.json"),
  TEMPLATE_MAP_PATH: z.string().default("./config/template-map.json"),
  TEMPLATE_ANGEBOT_PATH: z.string().default("./template/angebot-mietvertrag.html"),
  LOCAL_MIRROR_PATH: z.string().optional(),
  BANK_NAME: z.string().optional(),
  BANK_IBAN: z.string().optional(),
  BANK_BIC: z.string().optional()
});

const ConfigSchema = z.object({
  drive: z.object({
    appFolderId: z.string().nullable().default(null),
    appFolderName: z.string().default("Vermietungs-Anfragen"),
    dateFolderFormat: z.string().default("dd.MM.yyyy")
  }),
  calendar: z.object({
    timezone: z.string().default("Europe/Berlin"),
    blockTitleTemplate: z.string().default("Block {mieter} {technik}"),
    pickupReturnTitleTemplate: z.string().default("Abholung/Rückgabe {mieter} {technik}"),
    rentalTitleTemplate: z.string().default("Vermietung {mieter} {technik}"),
    pickupReturnRentalTitleTemplate: z.string().default("Vermietung {mieter} {technik} (Abholung/Rückgabe)")
  }),
  booking: z.object({
    reservationDays: z.number().default(7),
    defaultPickupTime: z.string().default("17:00"),
    defaultReturnTime: z.string().default("12:00"),
    defaultPickupLocation: z.string().default("Magellanstraße 4, 70771 Leinfelden-Echterdingen")
  }),
  cancellation: z.object({
    freeHoursBeforePickup: z.number().default(48),
    lateFeeRate: z.number().default(0.8),
    noShowRate: z.number().default(1),
    chargeByInvoice: z.boolean().default(true)
  }),
  pricing: z.object({ depositEur: z.number().default(150), depositVatRate: z.number().default(0), askForPrices: z.boolean().default(true) }),
  offerNumber: z.object({ format: z.string().default("A-{JJMMTT}-{NN}") }),
  playwrightProjectPath: z.string().default("/mnt/c/work/soundundlicht-stuttgart.de")
});

export interface AppConfig {
  root: string;
  env: z.infer<typeof EnvSchema>;
  config: z.infer<typeof ConfigSchema>;
  schema: TemplateMap;
  vatBasisPoints: number;
  paths: {
    localMirror?: string;
    state: string;
    counter: string;
    template: string;
    catalog: string;
    clientSecret: string;
    output: string;
    playwrightProject: string;
    defaultPickupLocation: string;
  };
}

export function loadConfig(root = process.cwd()): AppConfig {
  const env = EnvSchema.parse(process.env);
  const raw = JSON.parse(readFileSync(resolve(root, "config.json"), "utf8")) as Record<string, unknown>;
  const config = ConfigSchema.parse({
    drive: raw.drive ?? {},
    calendar: raw.calendar ?? {},
    booking: raw.booking ?? {},
    cancellation: raw.cancellation ?? {},
    pricing: raw.pricing ?? {},
    offerNumber: raw.offerNumber ?? {},
    playwrightProjectPath: raw.playwrightProjectPath
  });
  const schema = JSON.parse(readFileSync(resolve(root, env.TEMPLATE_MAP_PATH), "utf8")) as TemplateMap;
  const rawMirror = env.LOCAL_MIRROR_PATH?.trim();
  let localMirror: string | undefined;
  if (rawMirror) {
    const candidate = /^[A-Za-z]:[\\/]|^\/mnt\/[A-Za-z]\//.test(rawMirror)
      ? parseDrivePath(rawMirror).mount
      : resolve(root, rawMirror);
    localMirror = existsSync(candidate) ? candidate : undefined;
  }
  const paths = {
    localMirror,
    state: resolve(root, env.OFFERS_STATE_PATH),
    counter: resolve(root, env.COUNTER_PATH),
    template: resolve(root, env.TEMPLATE_ANGEBOT_PATH),
    catalog: resolve(root, env.CATALOG_PATH),
    clientSecret: resolve(root, env.GOOGLE_CLIENT_SECRET_PATH),
    output: resolve(root, "output"),
    playwrightProject: config.playwrightProjectPath,
    defaultPickupLocation: config.booking.defaultPickupLocation
  };
  return { root, env, config, schema, vatBasisPoints: rateFromEnv(env.DEFAULT_VAT_RATE), paths };
}
