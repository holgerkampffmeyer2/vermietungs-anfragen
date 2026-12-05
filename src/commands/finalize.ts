import { join } from "node:path";
import type { CliArgs } from "../cli.js";
import { hasFlag, isDryRun } from "../cli.js";
import type { AppConfig } from "../config.js";
import type { OfferData, OfferState, OfferStatus } from "../domain.js";
import { createOAuthClient } from "../google/auth.js";
import { createBlockEvent, calendarClient, createPickupReturnEvent } from "../google/calendar.js";
import { docsClient, documentText, readDocument, replaceTextRange } from "../google/docs.js";
import { driveClient, updatePdf, uploadPdf } from "../google/drive.js";
import { ensureOfferFolder, mirrorPdfLocally } from "../google/folder.js";
import { gmailClient, upsertDraftWithPdf } from "../google/gmail.js";
import { extractDataBlock, parseDataBlock, serializeDataBlock, updateCalculatedInBlock } from "../offer/data.js";
import { hashOfferData } from "../offer/hash.js";
import { renderOfferHtml } from "../offer/render.js";
import { copyAssets, readTemplate, renderPdf, writeHtml } from "../pdf.js";
import { confirm } from "../prompt.js";
import { loadOffers, markStep, upsertOffer } from "../state.js";
import { Step } from "../steps.js";

interface FinalizeOptions {
  dryRun: boolean;
  fromState: boolean;
  skipCalendar: boolean;
  skipDraft: boolean;
  forceNewPdf: boolean;
  forceNewDraft: boolean;
  skipConfirm: boolean;
}

const BLOCKED_STATUSES: OfferStatus[] = ["storniert", "archiviert"];

function readOptions(args: CliArgs): FinalizeOptions {
  const pdfOnly = hasFlag(args, "pdf-only");
  return {
    dryRun: isDryRun(args),
    fromState: hasFlag(args, "from-state"),
    skipCalendar: pdfOnly || hasFlag(args, "no-calendar"),
    skipDraft: pdfOnly || hasFlag(args, "no-draft"),
    forceNewPdf: hasFlag(args, "new-pdf"),
    forceNewDraft: hasFlag(args, "new-draft"),
    skipConfirm: hasFlag(args, "yes")
  };
}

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

/** Liest die Daten aus dem Doc (Default) oder aus dem gespeicherten State (`--from-state`). */
async function resolveData(
  options: FinalizeOptions,
  offer: OfferState,
  docs: ReturnType<typeof docsClient> | undefined,
  config: AppConfig
): Promise<{ data: OfferData; text?: string }> {
  if (options.fromState) {
    if (!offer.offerData) {
      throw new Error(`Angebot ${offer.number} hat noch keine gespeicherten Daten – zuerst finalize/offer ausführen`);
    }
    // Roundtrip über den serialisierten Block normalisiert u. a. die Kaution aus `fields.KAUTION`.
    const block = serializeDataBlock(structuredClone(offer.offerData), config.schema);
    const parsed = parseDataBlock(block, config.schema, config.vatBasisPoints);
    if (!parsed.data) {
      throw new Error(
        "Gespeicherter Datenstand ungültig:\n" + parsed.errors.map((error) => ` - ${error}`).join("\n")
      );
    }
    return { data: parsed.data };
  }

  if (!docs || !offer.docId) {
    throw new Error(`Angebot ${offer.number} hat noch kein Google Doc – zuerst offer ausführen`);
  }
  const text = documentText(await readDocument(docs, offer.docId));
  const parsed = parseDataBlock(text, config.schema, config.vatBasisPoints);
  if (!parsed.data) {
    throw new Error(
      "Datenblock ungültig:\n" + parsed.errors.map((error) => ` - ${error}`).join("\n")
    );
  }
  return { data: parsed.data, text };
}

export async function commandFinalize(args: CliArgs, config: AppConfig): Promise<void> {
  const number = args.positionals[0];
  if (!number) {
    throw new Error("Verwendung: finalize <angebotsnummer> [--dry-run] [--pdf-only] [--from-state]");
  }

  const options = readOptions(args);
  const offer = (await loadOffers(config.paths.state)).find((entry) => entry.number === number);
  if (!offer) {
    throw new Error(`Angebot ${number} nicht gefunden`);
  }
  if (BLOCKED_STATUSES.includes(offer.status)) {
    throw new Error(`Angebot ${number} ist ${offer.status} – finalize abgebrochen`);
  }
  if (offer.status === "bestätigt") {
    console.log("Hinweis: Das Angebot ist bereits bestätigt; bestehende Termine/Entwürfe werden aktualisiert.");
  }

  const needsDocs = !options.fromState;
  const needsGoogleWrite = !options.dryRun;
  const auth = needsDocs || needsGoogleWrite ? createOAuthClient(config.paths.clientSecret) : undefined;
  const docs = auth ? docsClient(auth) : undefined;

  const { data, text } = await resolveData(options, offer, docs, config);

  if (data.fields.ANGEBOTSNUMMER.trim() !== number) {
    throw new Error(
      `Angebotsnummer im Datenblock (${data.fields.ANGEBOTSNUMMER || "leer"}) passt nicht zu ${number}`
    );
  }

  console.log(`Quelle: ${options.fromState ? "gespeicherter State" : "Google Doc"}`);
  console.log("Änderungen:");
  for (const line of describeChanges(offer.offerData, data)) {
    console.log(" - " + line);
  }
  console.log("\nBerechnete Summen:", JSON.stringify(data.totals, null, 2));

  const pdfAction = offer.pdfId && !options.forceNewPdf ? "PDF aktualisieren" : "neue PDF hochladen";
  const draftAction = offer.draftId && !options.forceNewDraft ? "Gmail-Entwurf aktualisieren" : "Gmail-Entwurf anlegen";
  const planned = [
    options.fromState ? "Datenblock im Doc aus State schreiben" : "[ber]-Zellen im Doc aktualisieren",
    "HTML/PDF rendern",
    pdfAction,
    ...(options.skipCalendar ? [] : ["zwei Kalendertermine"]),
    ...(options.skipDraft ? [] : [draftAction])
  ];
  console.log("\nGeplante Schritte: " + planned.join(", ") + ".");

  if (options.dryRun) {
    console.log("\nDry-Run: es wurde nichts geschrieben.");
    return;
  }

  const alreadyFinalized = Boolean(
    offer.finalizedAt || offer.draftId || offer.calendarAllDayEventId || offer.calendarPickupReturnEventId
  );
  if (!options.skipConfirm) {
    const question = alreadyFinalized ? "Erneut finalisieren?" : "Finalisieren?";
    if (!await confirm(question)) {
      console.log("Abgebrochen.");
      return;
    }
  }

  offer.offerData = data;
  offer.dataBlock = serializeDataBlock(data, config.schema);
  markStep(offer, Step.DOC_DATA);
  await upsertOffer(config.paths.state, offer);

  if (!docs || !offer.docId) {
    throw new Error(`Angebot ${number} hat noch kein Google Doc`);
  }
  const block = options.fromState
    ? offer.dataBlock
    : extractDataBlock(text ?? documentText(await readDocument(docs, offer.docId)), config.schema);
  if (block) {
    const updatedBlock = options.fromState
      ? block
      : updateCalculatedInBlock(block, data, config.schema);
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

  const drive = driveClient(auth!);
  const folder = offer.driveFolderId && offer.driveFolderPath
    ? { id: offer.driveFolderId, path: offer.driveFolderPath, localPath: config.paths.localMirror ? join(config.paths.localMirror, offer.driveFolderPath.split("/").pop() ?? "") : undefined }
    : await ensureOfferFolder(drive, config, data.fields.ABHOL_DATUM);
  offer.driveFolderId = folder.id;
  offer.driveFolderPath = folder.path;
  if (offer.pdfId && !options.forceNewPdf) {
    offer.pdfId = await updatePdf(drive, offer.pdfId, pdf);
  } else {
    offer.pdfId = await uploadPdf(drive, folder.id, `${number}.pdf`, pdf);
  }
  offer.pdfLocalPath = mirrorPdfLocally(folder.localPath, pdfPath, `${number}.pdf`) ?? undefined;
  offer.pdfGeneratedAt = new Date().toISOString();
  offer.pdfDataHash = hashOfferData(data);
  markStep(offer, Step.PDF_UPLOAD);
  await upsertOffer(config.paths.state, offer);

  if (!options.skipCalendar) {
    const calendar = calendarClient(auth!);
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
    offer.calendarUpdatedAt = new Date().toISOString();
    offer.calendarDataHash = hashOfferData(data);
    await upsertOffer(config.paths.state, offer);
  }

  if (!options.skipDraft) {
    const gmail = gmailClient(auth!);
    offer.draftId = await upsertDraftWithPdf(gmail, options.forceNewDraft ? undefined : offer.draftId, {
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
    offer.draftUpdatedAt = new Date().toISOString();
    offer.draftDataHash = hashOfferData(data);
  }

  if (offer.status !== "bestätigt") {
    offer.status = "angebot";
  }
  if (!options.skipCalendar && !options.skipDraft) {
    offer.finalizedAt = new Date().toISOString();
  }
  await upsertOffer(config.paths.state, offer);

  const artifacts = [
    `PDF ${offer.pdfId}`,
    ...(options.skipDraft ? [] : [`Entwurf ${offer.draftId}`])
  ];
  console.log(`\nFertig: ${number} · ${artifacts.join(" · ")}`);
}
