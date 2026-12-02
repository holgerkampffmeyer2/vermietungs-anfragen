import { join, resolve } from "node:path";
import { readFileSync } from "node:fs";
import type { CliArgs } from "../cli.js";
import { isDryRun } from "../cli.js";
import type { AppConfig } from "../config.js";
import { createOAuthClient } from "../google/auth.js";
import { driveClient, uploadPdf } from "../google/drive.js";
import { ensureOfferFolder, mirrorPdfLocally } from "../google/folder.js";
import { renderOfferHtml } from "../offer/render.js";
import { copyAssets, readTemplate, renderPdf, writeHtml } from "../pdf.js";
import { confirm } from "../prompt.js";
import { loadOffers, markStep, upsertOffer } from "../state.js";

export async function commandProtocol(args: CliArgs, config: AppConfig): Promise<void> {
  const number = args.positionals[0];
  if (!number) throw new Error("Verwendung: protocol <angebotsnummer> [--dry-run]");
  const offer = (await loadOffers(config.paths.state)).find((e) => e.number === number);
  if (!offer?.offerData) throw new Error(`Angebot ${number} nicht gefunden oder ohne Angebotsdaten`);

  const data = offer.offerData;
  const htmlPath = join(config.paths.output, `${number}-uebergabeprotokoll.html`);
  const pdfPath = join(config.paths.output, `${number}-uebergabeprotokoll.pdf`);
  console.log(`Protokoll für ${number}: ${pdfPath}`);
  console.log(`Ordner: ${offer.driveFolderPath ?? "(wird ermittelt)"}`);
  if (isDryRun(args)) { console.log("\nDry-Run: es wurde nichts geschrieben."); return; }
  if (!await confirm("Übergabeprotokoll erzeugen und hochladen?")) { console.log("Abgebrochen."); return; }

  let tpl = readTemplate(resolve(config.root, "template/uebergabeprotokoll.html"));
  const css = readFileSync(resolve(config.root, "template/assets/document.css"), "utf8");
  tpl = tpl.replace('<link rel="stylesheet" href="assets/document.css">', `<style>\n${css}\n</style>`);
  writeHtml(htmlPath, renderOfferHtml(tpl, data));
  copyAssets(join(config.root, "template/assets"), config.paths.output);
  const pdf = await renderPdf(htmlPath, pdfPath, config.paths.playwrightProject);

  const auth = createOAuthClient(config.paths.clientSecret);
  const drive = driveClient(auth);
  const folder = offer.driveFolderId && offer.driveFolderPath
    ? { id: offer.driveFolderId, path: offer.driveFolderPath, localPath: config.paths.localMirror ? join(config.paths.localMirror, offer.driveFolderPath.split("/").pop() ?? "") : undefined }
    : await ensureOfferFolder(drive, config, data.fields.ABHOL_DATUM);
  offer.driveFolderId = folder.id; offer.driveFolderPath = folder.path;
  offer.protocolPdfId = await uploadPdf(drive, folder.id, `${number}-uebergabeprotokoll.pdf`, pdf);
  mirrorPdfLocally(folder.localPath, pdfPath, `${number}-uebergabeprotokoll.pdf`);
  markStep(offer, "protocol");
  await upsertOffer(config.paths.state, offer);
  console.log(`\nProtokoll erstellt: ${pdfPath} · Drive ${offer.protocolPdfId}`);
}
