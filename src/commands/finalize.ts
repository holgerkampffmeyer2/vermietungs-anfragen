import { join } from "node:path";
import type { CliArgs } from "../cli.js";
import { isDryRun } from "../cli.js";
import type { AppConfig } from "../config.js";
import type { OfferData } from "../domain.js";
import { createOAuthClient } from "../google/auth.js";
import { createBlockEvent, calendarClient, createPickupReturnEvent } from "../google/calendar.js";
import { docsClient, documentText, readDocument, replaceTextRange } from "../google/docs.js";
import { driveClient, uploadPdf } from "../google/drive.js";
import { ensureOfferFolder, mirrorPdfLocally } from "../google/folder.js";
import { createDraftWithPdf, gmailClient } from "../google/gmail.js";
import { extractDataBlock, parseDataBlock, serializeDataBlock, updateCalculatedInBlock } from "../offer/data.js";
import { renderOfferHtml } from "../offer/render.js";
import { copyAssets, readTemplate, renderPdf, writeHtml } from "../pdf.js";
import { confirm } from "../prompt.js";
import { loadOffers, markStep, upsertOffer } from "../state.js";
import { Step } from "../steps.js";

function describeChanges(previous: OfferData | undefined, next: OfferData): string[] {
  if (!previous) {
    return ["Erstmalige Übernahme der Doc-Daten"];
  }
  const changes: string[] = [];
  for (const [key, value] of Object.entries(next.fields)) {
    const old = previous.fields[key as keyof typeof previous.fields];
    if (old !== value) {
      changes.push(`${key}: "${old}" → "${value}"`);
    }
  }
  for (const key of ["nettoCents", "mwstCents", "bruttoCents", "gesamtCents"] as const) {
    if (previous.totals[key] !== next.totals[key]) {
      changes.push(`${key}: ${previous.totals[key]} → ${next.totals[key]}`);
    }
  }
  return changes.length ? changes : ["Keine Änderungen zum bisherigen Stand"];
}

export async function commandFinalize(args: CliArgs, config: AppConfig): Promise<void> {
  const number = args.positionals[0];
  if (!number) {
    throw new Error("Verwendung: finalize <angebotsnummer> [--dry-run]");
  }

  const offer = (await loadOffers(config.paths.state)).find((entry) => entry.number === number);
  if (!offer) {
    throw new Error(`Angebot ${number} nicht gefunden`);
  }
  if (!offer.docId) {
    throw new Error(`Angebot ${number} hat noch kein Google Doc – zuerst offer ausführen`);
  }

  const auth = createOAuthClient(config.paths.clientSecret);
  const docs = docsClient(auth);
  const text = documentText(await readDocument(docs, offer.docId));
  const parsed = parseDataBlock(text, config.schema, config.vatBasisPoints);
  if (!parsed.data) {
    throw new Error(
      "Datenblock ungültig:\n" + parsed.errors.map((error) => ` - ${error}`).join("\n")
    );
  }
  const data = parsed.data;

  console.log("Änderungen aus dem Google Doc:");
  for (const line of describeChanges(offer.offerData, data)) {
    console.log(" - " + line);
  }
  console.log("\nBerechnete Summen:", JSON.stringify(data.totals, null, 2));
  console.log("\nGeplante Schritte: [ber]-Zellen im Doc, HTML/PDF, PDF-Upload, zwei Kalendertermine, Gmail-Entwurf.");

  const alreadyFinalized = Boolean(
    offer.finalizedAt || offer.draftId || offer.calendarAllDayEventId || offer.calendarPickupReturnEventId
  );
  if (alreadyFinalized) {
    console.log(
      "\nHinweis: Dieses Angebot wurde bereits finalisiert. Ein erneuter Lauf erzeugt eine neue PDF und einen neuen Gmail-Entwurf; vorhandene Kalendertermine werden aktualisiert."
    );
  }

  if (isDryRun(args)) {
    console.log("\nDry-Run: es wurde nichts geschrieben.");
    return;
  }
  const question = alreadyFinalized
    ? "Erneut finalisieren (neue PDF, neuer Entwurf, Termine aktualisieren)?"
    : "Finalisieren?";
  if (!await confirm(question)) {
    console.log("Abgebrochen.");
    return;
  }

  offer.offerData = data;
  offer.dataBlock = serializeDataBlock(data, config.schema);
  markStep(offer, Step.DOC_DATA);
  await upsertOffer(config.paths.state, offer);

  const rawBlock = extractDataBlock(text, config.schema);
  if (rawBlock) {
    const updatedBlock = updateCalculatedInBlock(rawBlock, data, config.schema);
    offer.docRevisionId = await replaceTextRange(
      docs,
      offer.docId,
      config.schema.blockStart,
      config.schema.blockEnd,
      updatedBlock
    );
    markStep(offer, Step.DOC_WRITE_BACK);
    await upsertOffer(config.paths.state, offer);
  }

  const htmlPath = join(config.paths.output, `${number}.html`);
  const pdfPath = join(config.paths.output, `${number}.pdf`);
  writeHtml(htmlPath, renderOfferHtml(readTemplate(config.paths.template), data));
  copyAssets(join(config.root, "template/assets"), config.paths.output);
  const pdf = await renderPdf(htmlPath, pdfPath, config.paths.playwrightProject);
  markStep(offer, Step.PDF);
  await upsertOffer(config.paths.state, offer);

  const drive = driveClient(auth);
  const folder = offer.driveFolderId && offer.driveFolderPath
    ? { id: offer.driveFolderId, path: offer.driveFolderPath, localPath: config.paths.localMirror ? join(config.paths.localMirror, offer.driveFolderPath.split("/").pop() ?? "") : undefined }
    : await ensureOfferFolder(drive, config, data.fields.ABHOL_DATUM);
  offer.driveFolderId = folder.id;
  offer.driveFolderPath = folder.path;
  offer.pdfId = await uploadPdf(drive, folder.id, `${number}.pdf`, pdf);
  offer.pdfLocalPath = mirrorPdfLocally(folder.localPath, pdfPath, `${number}.pdf`) ?? undefined;
  markStep(offer, Step.PDF_UPLOAD);
  await upsertOffer(config.paths.state, offer);

  const calendar = calendarClient(auth);
  const calendarId = config.env.CALENDAR_ID;
  const calendarConfig = {
    timezone: config.config.calendar.timezone,
    blockTitleTemplate: config.config.calendar.blockTitleTemplate,
    pickupReturnTitleTemplate: config.config.calendar.pickupReturnTitleTemplate
  };
  offer.calendarAllDayEventId = await createBlockEvent(
    calendar, calendarId, calendarConfig, data, offer.calendarAllDayEventId
  );
  markStep(offer, Step.CALENDAR_BLOCK);
  await upsertOffer(config.paths.state, offer);

  offer.calendarPickupReturnEventId = await createPickupReturnEvent(
    calendar, calendarId, calendarConfig, data, offer.calendarPickupReturnEventId
  );
  markStep(offer, Step.CALENDAR_PICKUP_RETURN);
  await upsertOffer(config.paths.state, offer);

  const gmail = gmailClient(auth);
  offer.draftId = await createDraftWithPdf(gmail, {
    from: config.env.GMAIL_USER,
    to: offer.inquiry.email,
    subject: data.fields.BETREFF,
    body: [
      `Hallo ${data.fields.KUNDE_NAME},`,
      "",
      `anbei das Angebot ${number} für ${data.fields.TECHNIK}.`,
      `Abholung: ${data.fields.ABHOL_DATUM} ${data.fields.ABHOL_UHRZEIT} Uhr, Rückgabe: ${data.fields.RUECKGABE_DATUM} ${data.fields.RUECKGABE_UHRZEIT} Uhr.`,
      "",
      "Wenn das so passt, gib mir kurz Bescheid. Bezahlung und Einweisung machen wir dann am Abholtag – Barzahlung, PayPal oder Echtzeitüberweisung sind möglich.",
      "",
      "Viele Grüße",
      "Holger"
    ].join("\n"),
    attachmentName: `${number}.pdf`,
    attachment: pdf
  });
  markStep(offer, Step.DRAFT);

  offer.status = "angebot";
  offer.finalizedAt = new Date().toISOString();
  await upsertOffer(config.paths.state, offer);

  console.log(`\nFertig: ${number} · PDF ${offer.pdfLocalPath ?? pdfPath} · Entwurf ${offer.draftId}`);
}
