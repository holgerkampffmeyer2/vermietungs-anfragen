import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { CliArgs } from "./cli.js";
import { optionString, parseArgs } from "./cli.js";
import { commandConfirm } from "./commands/confirm.js";
import { commandExpire } from "./commands/expire.js";
import { commandFinalize } from "./commands/finalize.js";
import { commandImportPdf } from "./commands/import-pdf.js";
import { commandInvoice } from "./commands/invoice.js";
import { commandOffer } from "./commands/offer.js";
import { commandProtocol } from "./commands/protocol.js";
import { commandStorno } from "./commands/storno.js";
import { loadConfig } from "./config.js";
import { createOAuthClient } from "./google/auth.js";
import { driveClient } from "./google/drive.js";
import { createAppFolder, resolveAppFolder } from "./google/folder.js";
import { gmailClient, readMessage, searchInquiries } from "./google/gmail.js";
import { closePrompt } from "./prompt.js";
import { loadOffers } from "./state.js";

const help = `Verfügbare Befehle:
  auth                                    OAuth-Consent (script: pnpm auth:oauth)
  doctor                                  Konfiguration und Tokens prüfen
  setup [--folder-id <id>]                App-Ordner in Drive anlegen/prüfen
  inquiries [--date TT.MM.JJJJ] [--q ...] Anfragen lesend suchen
  inspect <gmailId>                       Rohinhalt einer Mail anzeigen
  offer [--date ...] [--q ...] [--dry-run] Angebot aus Gmail vorbereiten (Google Doc)
  offer --manual --name "..." --email "..." --address "..." --positions-file <pfad.json>
        --pickup-date TT.MM.JJJJ --pickup-time HH:MM --return-date TT.MM.JJJJ
        --return-time HH:MM [--technique "..."] [--deposit 200] [--occasion "..."] [--dry-run]
                                           Angebot ohne Gmail-Thread aus Prompt/CLI vorbereiten
  finalize <angebotsnummer> [--dry-run] [--pdf-only] [--no-calendar] [--no-draft]
           [--from-state] [--new-pdf] [--new-draft] [--yes]
                                          Doc lesen, PDF, Termine, Entwurf
  import-pdf <pdf-datei> [--invoice] [--dry-run]
                                           PDF-Angebot importieren, State anlegen, optional Rechnung
  status [<angebotsnummer>]               Status und veraltete Artefakte anzeigen
  resume <angebotsnummer>                 Fehlende und veraltete Schritte anzeigen
  template inspect                        Tokens und Datenblock-Schema anzeigen
  confirm <nr> [--dry-run]                Zusage: Termine auf Vermietung umbenennen
  storno <nr> [--grund ...] [--dry-run]   Storno-Rechnung + Entwurf
  invoice <nr> [--dry-run] [--paid-at-pickup]  Rechnung (nur auf ausdrückliche Aufforderung)
  protocol <nr> [--dry-run]               Übergabeprotokoll (nur auf Aufforderung)
  expire                                  abgelaufene Reservierungen anzeigen
`;

function commandDoctor(config: ReturnType<typeof loadConfig>): void {
  const checks: Array<[string, boolean]> = [
    ["config.json", existsSync(resolve(config.root, "config.json"))],
    ["template-map.json", existsSync(resolve(config.root, config.env.TEMPLATE_MAP_PATH))],
    ["angebot-mietvertrag.html", existsSync(config.paths.template)],
    ["OAuth-Client", existsSync(config.paths.clientSecret)],
    ["Token", existsSync(resolve(config.root, ".secrets/token.json"))],
    ["Katalog", existsSync(config.paths.catalog)],
    ["Drive-App-Ordner-ID", Boolean(config.config.drive.appFolderId)]
  ];
  for (const [name, ok] of checks) {
    console.log(`${ok ? "OK  " : "FEHLT"} ${name}`);
  }
  console.log(`Drive-App: ${config.config.drive.appFolderName} (${config.config.drive.appFolderId ?? "nicht gesetzt"})`);
  console.log(`Lokaler Spiegel: ${config.paths.localMirror ?? "deaktiviert (nur output/)"}`);
}

async function commandInquiries(args: CliArgs, config: ReturnType<typeof loadConfig>): Promise<void> {
  const auth = createOAuthClient(config.paths.clientSecret);
  const hits = await searchInquiries(gmailClient(auth), optionString(args, "q") ?? `newer_than:${config.env.GMAIL_DEFAULT_LOOKBACK_DAYS}d`);
  hits.forEach((hit, index) => console.log(`${index + 1}. ${hit.id} | ${hit.date} | ${hit.subject} | ${hit.sender}`));
}

async function commandInspect(args: CliArgs, config: ReturnType<typeof loadConfig>): Promise<void> {
  const id = args.positionals[0];
  if (!id) {
    throw new Error("Verwendung: inspect <gmailId>");
  }
  const auth = createOAuthClient(config.paths.clientSecret);
  const mail = await readMessage(gmailClient(auth), id);
  console.log(`${mail.subject}\n${mail.sender}\n${mail.date}\n\n${mail.body}`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.command === "help" || args.command === "--help") {
    console.log(help);
    return;
  }
  const config = loadConfig();

  switch (args.command) {
    case "doctor":
      commandDoctor(config);
      break;
    case "setup": {
      const auth = createOAuthClient(config.paths.clientSecret);
      const drive = driveClient(auth);
      let folderId = config.config.drive.appFolderId;
      let created = false;
      if (args.options["folder-id"]) {
        folderId = String(args.options["folder-id"]);
      }
      if (!folderId) {
        folderId = await createAppFolder(drive, config.config.drive.appFolderName);
        created = true;
      }
      const cfgPath = resolve(config.root, "config.json");
      const raw = JSON.parse(readFileSync(cfgPath, "utf8")) as Record<string, unknown>;
      raw.drive = { ...(raw.drive as Record<string, unknown> ?? {}), appFolderId: folderId, appFolderName: config.config.drive.appFolderName };
      writeFileSync(cfgPath, JSON.stringify(raw, null, 2) + "\n", "utf8");
      config.config.drive.appFolderId = folderId;
      const folder = await resolveAppFolder(drive, config);
      console.log(`${created ? "Angelegt" : "Geprüft"}: ${folder.name} → ID ${folder.id}`);
      console.log(`URL: https://drive.google.com/drive/folders/${folder.id}`);
      console.log("Hinweis: Ordner kann in der Drive-UI verschoben werden (z. B. unter DJ Gewerbe); ID/Zugriff bleiben erhalten.");
      if (args.options["folder-id"]) console.log("Hinweis: --folder-id setzt nur die ID; mit drive.file muss der Ordner der App freigegeben/erstellt sein.");
      break;
    }
    case "inquiries":
      await commandInquiries(args, config);
      break;
    case "inspect":
      await commandInspect(args, config);
      break;
    case "offer":
      await commandOffer(args, config);
      break;
    case "finalize":
      await commandFinalize(args, config);
      break;
    case "status": {
      const offers = await loadOffers(config.paths.state);
      const selected = args.positionals[0];
      const { staleFinalizeSteps } = await import("./state.js");
      for (const offer of selected ? offers.filter((entry) => entry.number === selected) : offers) {
        const stale = staleFinalizeSteps(offer);
        const suffix = stale.length ? ` | veraltet: ${stale.join(",")}` : "";
        console.log(`${offer.number} | ${offer.status} | ${offer.completedSteps.join(",") || "keine Schritte"}${suffix}`);
      }
      break;
    }
    case "resume": {
      const number = args.positionals[0];
      const offer = (await loadOffers(config.paths.state)).find((entry) => entry.number === number);
      if (!offer) {
        throw new Error(`Angebot ${number ?? "?"} nicht gefunden`);
      }
      const { STEP_LABELS, STEP_ORDER } = await import("./steps.js");
      const { staleFinalizeSteps } = await import("./state.js");
      const missing = STEP_ORDER.filter((step) => !offer.completedSteps.includes(step));
      console.log(missing.length ? `Fehlend: ${missing.join(", ")}` : "Alle Schritte vorhanden.");
      const stale = staleFinalizeSteps(offer);
      if (stale.length) {
        const labels = stale.map((artifact) => artifact === "pdf" ? "PDF" : artifact === "calendar" ? "Kalender" : STEP_LABELS.draft);
        console.log(`Veraltet (Datenstand geändert): ${labels.join(", ")}`);
      }
      break;
    }
    case "template": {
      const schema = config.schema;
      const template = readFileSync(config.paths.template, "utf8");
      const tokens = [...new Set(template.match(/\{\{[A-Z_]+\}\}/g) ?? [])].sort();
      console.log(`Tokens (${tokens.length}): ${tokens.join(" ")}`);
      console.log(`Datenblock: ${schema.blockStart} … ${schema.blockEnd}`);
      break;
    }
    case "import-pdf":
      await commandImportPdf(args, config);
      break;
    case "auth":
      console.log("OAuth-Consent: pnpm auth:oauth");
      break;
    case "confirm":
      await commandConfirm(args, config);
      break;
    case "storno":
      await commandStorno(args, config);
      break;
    case "invoice":
      await commandInvoice(args, config);
      break;
    case "protocol":
      await commandProtocol(args, config);
      break;
    case "expire":
      await commandExpire(args, config);
      break;
    default:
      console.log(`Unbekannter Befehl: ${args.command}\n\n${help}`);
  }
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(() => closePrompt());
